import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import { whiteNoisePlayer } from '../utils/sounds';
import Timer from '../components/Timer';
import MemberList from '../components/MemberList';
import ChatBox from '../components/ChatBox';
import Leaderboard from '../components/Leaderboard';
import WhiteNoise from '../components/WhiteNoise';

const INITIAL_TIMER = {
  mode: 'pomodoro', phase: 'idle', remaining: 25 * 60, elapsed: 0,
  totalDuration: 25 * 60, focusDuration: 25 * 60, breakDuration: 5 * 60,
  startedBy: null,
};

export default function RoomPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { getSocket, connected } = useSocket();

  // ✅ 从路由 state 获取房间数据（创建/加入时传入，跳过 HTTP join）
  const passedRoom = location.state?.roomData || null;
  const [room, setRoom] = useState(passedRoom);
  const [members, setMembers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [timerState, setTimerState] = useState(INITIAL_TIMER);
  const [error, setError] = useState('');
  const [httpJoinNeeded] = useState(!passedRoom); // 有预传数据就不需要 HTTP join
  const [fetching, setFetching] = useState(!passedRoom);
  const [fetchError, setFetchError] = useState('');
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const errorTimerRef = useRef(null);
  const socketRef = useRef(null);
  const joinedRoomIdRef = useRef(null);   // 已通过 room:join 进入的房间 id；用于区分「首次进房」和「断线重连」
  const leaveTimerRef = useRef(null);     // 延迟发送 room:leave 的定时器（StrictMode 保护）
  const hasRoom = !!room;

  // ==================== HTTP join（仅在无预传数据时执行） ====================
  useEffect(() => {
    if (!httpJoinNeeded) return;
    let cancelled = false;

    async function fetchRoom() {
      try {
        const res = await api.post(`/rooms/${roomId}/join`);
        if (cancelled) return;
        setRoom(res.data.room);
        setFetching(false);
      } catch (err) {
        if (cancelled) return;
        setFetchError(err.response?.data?.error || '加入房间失败');
        setFetching(false);
      }
    }

    fetchRoom();
    return () => { cancelled = true; };
  }, [roomId, httpJoinNeeded]);

  // ==================== Socket 连接 ====================
  // 依赖里只放「是否已拿到房间 / 是否连上 / 房间号」这类稳定值；
  // 不能依赖 room 对象本身——room:state 每次都会 setRoom(新对象)，否则会反复触发本 effect 重发 room:join。
  useEffect(() => {
    if (!hasRoom) return;        // 还没拿到房间数据
    if (!connected) return;      // socket 还没连上
    const socket = getSocket();
    if (!socket) return;

    socketRef.current = socket;
    const numericRoomId = parseInt(roomId, 10);

    // 首次进入该房间：发送 room:join（带密码）；断线后重连回来：发送 room:reconnect 恢复
    if (joinedRoomIdRef.current !== numericRoomId) {
      const joinData = { roomId: numericRoomId };
      if (location.state?.password) joinData.password = location.state.password;
      socket.emit('room:join', joinData);
      joinedRoomIdRef.current = numericRoomId;
    } else {
      socket.emit('room:reconnect', { roomId: numericRoomId });
    }

    const showToast = (msg, type) => {
      setError(msg);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      const dur = type === 'success' ? 5000 : 4000;
      errorTimerRef.current = setTimeout(() => setError(''), dur);
    };

    // 全部用「具名函数」绑定，清理时按函数逐个 off，
    // 避免 socket.off('disconnect') 把 SocketProvider 自己注册的 disconnect 监听也一起删掉
    const onRoomState = (data) => {
      setRoom(data.room);
      setMembers(data.members || []);
      setMessages(data.messages || []);
      if (data.timer) setTimerState((prev) => ({ ...prev, ...data.timer }));
      if (data.leaderboard) setLeaderboard(data.leaderboard);
    };
    const onMemberJoined = (data) => {
      setMembers((prev) => {
        const exists = prev.find((m) => m.userId === data.userId);
        return exists
          ? prev.map((m) => (m.userId === data.userId ? { ...m, ...data, isOnline: true } : m))
          : [...prev, { ...data, isOnline: true }];
      });
    };
    const onMemberLeft = (data) => setMembers((prev) => prev.filter((m) => m.userId !== data.userId));
    const onMemberStatus = (data) => setMembers((prev) => prev.map((m) => (m.userId === data.userId ? { ...m, ...data } : m)));
    const onTimerStarted = (data) => setTimerState((prev) => ({ ...prev, ...data }));
    const onTimerTick = (data) => setTimerState((prev) => ({ ...prev, ...data }));
    const onPhaseChange = (data) => {
      setTimerState((prev) => ({ ...prev, phase: data.phase }));
      showToast(data.message, data.message.includes('休息') ? 'success' : 'info');
    };
    const onTimerCancelled = () => setTimerState(INITIAL_TIMER);
    const onChatMessage = (data) => setMessages((prev) => [...prev, data]);
    const onSocketError = (data) => showToast(data.message, 'error');
    const onDisconnect = () => setError('连接断开，正在重连...');
    const onOwnerChanged = (data) => {
      setRoom((prev) => prev ? {
        ...prev,
        creator_id: data.newOwnerId,
        creator_nickname: data.newOwnerNickname,
      } : prev);
      showToast(data.message, 'info');
    };
    const onRoomUpdated = (data) => {
      if (data.room) setRoom(data.room);
    };

    socket.on('room:state', onRoomState);
    socket.on('member:joined', onMemberJoined);
    socket.on('member:left', onMemberLeft);
    socket.on('member:status', onMemberStatus);
    socket.on('members:update', setMembers);
    socket.on('timer:started', onTimerStarted);
    socket.on('timer:tick', onTimerTick);
    socket.on('timer:phaseChange', onPhaseChange);
    socket.on('timer:cancelled', onTimerCancelled);
    socket.on('chat:message', onChatMessage);
    socket.on('leaderboard:update', setLeaderboard);
    socket.on('error', onSocketError);
    socket.on('disconnect', onDisconnect);
    socket.on('room:ownerChanged', onOwnerChanged);
    socket.on('room:updated', onRoomUpdated);

    return () => {
      socket.off('room:state', onRoomState);
      socket.off('member:joined', onMemberJoined);
      socket.off('member:left', onMemberLeft);
      socket.off('member:status', onMemberStatus);
      socket.off('members:update', setMembers);
      socket.off('timer:started', onTimerStarted);
      socket.off('timer:tick', onTimerTick);
      socket.off('timer:phaseChange', onPhaseChange);
      socket.off('timer:cancelled', onTimerCancelled);
      socket.off('chat:message', onChatMessage);
      socket.off('leaderboard:update', setLeaderboard);
      socket.off('error', onSocketError);
      socket.off('disconnect', onDisconnect);
      socket.off('room:ownerChanged', onOwnerChanged);
      socket.off('room:updated', onRoomUpdated);
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
    };
  }, [hasRoom, connected, roomId, getSocket]);

  // ==================== 离开 & 删除 ====================
  const handleLeave = useCallback(() => {
    setShowLeaveConfirm(true);
  }, []);

  const handleConfirmLeave = useCallback(() => {
    setShowLeaveConfirm(false);
    if (socketRef.current) socketRef.current.emit('room:leave');
    whiteNoisePlayer.stop();
    navigate('/lobby');
  }, [navigate]);

  const handleCancelLeave = useCallback(() => {
    setShowLeaveConfirm(false);
  }, []);

  const handleDeleteRoom = useCallback(async () => {
    if (!window.confirm('确定要删除这个房间吗？此操作不可撤销。')) return;
    try {
      await api.delete(`/rooms/${roomId}`);
      navigate('/lobby');
    } catch (err) {
      setError(err.response?.data?.error || '删除失败');
    }
  }, [roomId, navigate]);

  // 真实离开页面（组件卸载）时才发送 room:leave。
  // 延迟到下一个宏任务再发：React 18 StrictMode 开发态会在 mount 后立刻 cleanup 再 mount，
  // 重新挂载时下面的 setup 会 clearTimeout，从而不会误发 room:leave（生产构建不受影响）。
  useEffect(() => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    return () => {
      leaveTimerRef.current = setTimeout(() => {
        leaveTimerRef.current = null;
        whiteNoisePlayer.stop();
        const s = socketRef.current;
        if (s && s.connected) s.emit('room:leave');
      }, 0);
    };
  }, []);

  // ==================== 操作 ====================
  const emit = (event, data) => socketRef.current?.emit(event, data);

  const handleStartTimer = (options) => emit('timer:start', options);
  const handleStopTimer = () => emit('timer:stop');
  const handleCancelTimer = () => emit('timer:cancel');
  const handleSendMessage = (content) => emit('chat:message', { content });

  // ==================== 加载中 / 错误 ====================
  if (!room) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center max-w-sm">
          {fetching ? (
            <>
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto" />
              <p className="mt-4 text-gray-500">加入房间中...</p>
            </>
          ) : (
            <>
              <div className="text-5xl mb-4">😕</div>
              <p className="text-red-500 font-medium">{fetchError || '无法加入房间'}</p>
              <button onClick={() => navigate('/lobby')} className="mt-4 px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition">
                返回大厅
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const isCreator = room.creator_id === user?.id;

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={handleLeave} className="text-gray-400 hover:text-gray-600 transition p-1">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-lg font-bold text-gray-800 truncate max-w-[200px]">{room.name}</h1>
            <span className={`text-xs px-2 py-0.5 rounded-full ${room.has_password ? 'bg-amber-100 text-amber-700' : room.is_private ? 'bg-purple-100 text-purple-600' : 'bg-blue-100 text-blue-600'}`}>
              {room.has_password ? '🔐 密码保护' : room.is_private ? '🔒 私密' : '🌐 公开'}
            </span>
            {!connected && <span className="text-xs px-2 py-0.5 bg-red-100 text-red-600 rounded-full animate-pulse">重连中</span>}
          </div>
          <div className="flex items-center gap-2">
            <WhiteNoise />
            <button onClick={() => navigate('/home')} className="px-3 py-1.5 text-sm text-gray-500 hover:text-primary-600 rounded-lg transition">🏠 主页</button>
            {isCreator && (
              <button onClick={handleDeleteRoom} className="px-3 py-1.5 text-sm text-red-500 hover:bg-red-50 rounded-lg transition">🗑 删除</button>
            )}
          </div>
        </div>
      </nav>

      {error && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 mt-2">
          <div className={`px-4 py-2 rounded-lg text-sm font-medium shadow-lg ${
            error.includes('重连') || error.includes('断开') ? 'bg-red-500 text-white' :
            error.includes('休息') || error.includes('结束') ? 'bg-green-500 text-white' :
            'bg-amber-500 text-white'
          }`}>{error}</div>
        </div>
      )}

      {/* 离开确认弹窗 */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={handleCancelLeave}>
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4" onClick={(e) => e.stopPropagation()}>
            <div className="text-center mb-4">
              <div className="text-5xl mb-3">🚪</div>
              <h3 className="text-lg font-semibold text-gray-800">离开房间</h3>
              <p className="text-sm text-gray-500 mt-2">
                确定要离开 <span className="font-medium text-gray-700">"{room.name}"</span> 吗？
              </p>
              {isCreator && members.length > 1 && (
                <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2 mt-3">
                  ⚠️ 你是房主，离开后房主将自动转让给最早加入的成员
                </p>
              )}
            </div>
            <div className="flex gap-3">
              <button onClick={handleCancelLeave}
                className="flex-1 py-2.5 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 transition">
                留下
              </button>
              <button onClick={handleConfirmLeave}
                className="flex-1 py-2.5 bg-red-500 text-white rounded-lg font-medium hover:bg-red-600 transition">
                离开
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="lg:col-span-1 space-y-4">
            <Timer timerState={timerState} onStart={handleStartTimer} onStop={handleStopTimer} onCancel={handleCancelTimer} />
            <MemberList members={members} />
          </div>
          <div className="lg:col-span-2 h-[calc(100vh-10rem)]">
            <ChatBox messages={messages} timerPhase={timerState.phase} onSend={handleSendMessage} />
          </div>
          <div className="lg:col-span-1 space-y-4">
            <Leaderboard leaderboard={leaderboard} />
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
              <h3 className="text-sm font-medium text-gray-500 mb-3">ℹ️ 房间信息</h3>
              <div className="space-y-2 text-sm text-gray-600">
                <div className="flex justify-between"><span>创建者</span><span className="font-medium text-gray-800">{room.creator_nickname}</span></div>
                <div className="flex justify-between"><span>人数</span><span>{members.length}/8</span></div>
                <div className="flex justify-between"><span>类型</span><span>{room.has_password ? '🔐 密码保护' : room.is_private ? '🔒 私密' : '🌐 公开'}</span></div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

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
  mode: 'pomodoro', phase: 'idle', pausedPhase: null, pausedReason: null,
  remaining: 25 * 60, elapsed: 0, totalDuration: 25 * 60,
  focusDuration: 25 * 60, breakDuration: 5 * 60,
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

  // 密码房直链 / 刷新：HTTP 加入时需要密码输入
  const [passwordNeeded, setPasswordNeeded] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [joinPasswordError, setJoinPasswordError] = useState('');

  // 勿扰模式（仅个人本地开关，persist 到 localStorage）
  const [dnd, setDnd] = useState(() => {
    try { return localStorage.getItem('vsr_dnd') === '1'; } catch { return false; }
  });
  const [dndExpanded, setDndExpanded] = useState(false);
  const [dndUnread, setDndUnread] = useState(0);

  const errorTimerRef = useRef(null);
  const socketRef = useRef(null);
  const joinedRoomIdRef = useRef(null);   // 已通过 room:join 进入的房间 id；用于区分「首次进房」和「断线重连」
  const leaveTimerRef = useRef(null);     // 延迟发送 room:leave 的定时器（StrictMode 保护）
  const passwordRef = useRef(location.state?.password || '');
  const dndRef = useRef(dnd);
  const dndExpandedRef = useRef(dndExpanded);
  const hasRoom = !!room;

  useEffect(() => { dndRef.current = dnd; }, [dnd]);
  useEffect(() => { dndExpandedRef.current = dndExpanded; }, [dndExpanded]);

  // ==================== HTTP join（仅在无预传数据时执行；支持密码房） ====================
  const tryJoinRoom = useCallback(async (pwd) => {
    setFetching(true);
    setJoinPasswordError('');
    try {
      const body = {};
      if (pwd) body.password = pwd;
      const res = await api.post(`/rooms/${roomId}/join`, body);
      passwordRef.current = pwd || '';
      setPasswordNeeded(false);
      setRoom(res.data.room);
      setFetching(false);
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.error || '加入房间失败';
      setFetching(false);
      if (status === 403 && msg.includes('密码')) {
        setPasswordNeeded(true);
        setJoinPasswordError(pwd ? msg : '');
        return;
      }
      setFetchError(msg);
    }
  }, [roomId]);

  useEffect(() => {
    if (!httpJoinNeeded) return;
    tryJoinRoom('');
  }, [httpJoinNeeded, tryJoinRoom]);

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
      if (passwordRef.current) joinData.password = passwordRef.current;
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
      setTimerState((prev) => ({ ...prev, phase: data.phase, pausedPhase: null, pausedReason: null }));
      showToast(data.message, data.message.includes('休息') ? 'success' : 'info');
    };
    const onTimerCancelled = () => setTimerState({ ...INITIAL_TIMER });
    const onChatMessage = (data) => {
      setMessages((prev) => [...prev, data]);
      // 勿扰且聊天区收起时：不显示内容、不自动滚动，只累加未读计数（自己发的消息不算）
      if (dndRef.current && !dndExpandedRef.current && data.userId !== user?.id) {
        setDndUnread((n) => n + 1);
      }
    };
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
  const leaveRoomAndGo = useCallback((path) => {
    if (socketRef.current?.connected) socketRef.current.emit('room:leave');
    whiteNoisePlayer.stop();
    navigate(path);
  }, [navigate]);

  const handleLeave = useCallback(() => {
    setShowLeaveConfirm(true);
  }, []);

  const handleConfirmLeave = useCallback(() => {
    setShowLeaveConfirm(false);
    leaveRoomAndGo('/lobby');
  }, [leaveRoomAndGo]);

  const handleCancelLeave = useCallback(() => {
    setShowLeaveConfirm(false);
  }, []);

  const handleGoHome = useCallback(() => {
    leaveRoomAndGo('/home');
  }, [leaveRoomAndGo]);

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
        if (s && s.connected) {
          s.emit('room:leave');
        } else {
          // 断线/异常卸载时用 HTTP 兜底，避免成员记录残留在房间里
          api.post(`/rooms/${roomId}/leave`).catch(() => {});
        }
      }, 0);
    };
  }, [roomId]);

  // ==================== 勿扰模式（个人本地开关） ====================
  const handleToggleDnd = useCallback(() => {
    setDnd((prev) => {
      const next = !prev;
      try { localStorage.setItem('vsr_dnd', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
    setDndExpanded(false);
    setDndUnread(0);
  }, []);

  const handleExpandDnd = useCallback(() => {
    setDndExpanded(true);
    setDndUnread(0);
  }, []);

  const handleCollapseDnd = useCallback(() => {
    setDndExpanded(false);
    setDndUnread(0);
  }, []);

  // ==================== 操作 ====================
  const emit = (event, data) => socketRef.current?.emit(event, data);

  const handleStartTimer = (options) => emit('timer:start', options);
  const handleStopTimer = () => emit('timer:stop');
  const handleCancelTimer = () => emit('timer:cancel');
  const handlePauseTimer = () => emit('timer:pause');
  const handleResumeTimer = () => emit('timer:resume');
  const handleSendMessage = (content) => emit('chat:message', { content });

  // ==================== 加载中 / 密码输入 / 错误 ====================
  if (!room) {
    if (passwordNeeded) {
      const submitPassword = (e) => {
        e.preventDefault();
        if (!passwordInput.trim()) {
          setJoinPasswordError('请输入房间密码');
          return;
        }
        tryJoinRoom(passwordInput.trim());
      };
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4">
            <div className="text-center mb-4">
              <div className="text-5xl mb-3">🔐</div>
              <h3 className="text-lg font-semibold text-gray-800">这是密码房间</h3>
              <p className="text-sm text-gray-500 mt-1">请输入房间密码后进入（可在大厅房间卡片看到房间名）</p>
            </div>
            {joinPasswordError && (
              <div className="mb-3 p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{joinPasswordError}</div>
            )}
            <form onSubmit={submitPassword} className="space-y-4">
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="请输入房间密码"
                maxLength={20}
                autoFocus
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              />
              <div className="flex gap-3">
                <button type="button" onClick={() => navigate('/lobby')}
                  className="flex-1 py-2.5 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 transition">
                  返回大厅
                </button>
                <button type="submit" disabled={fetching}
                  className="flex-1 py-2.5 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 disabled:opacity-50 transition">
                  {fetching ? '验证中...' : '进入房间'}
                </button>
              </div>
            </form>
          </div>
        </div>
      );
    }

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
            <button onClick={handleLeave} className="text-gray-400 hover:text-gray-600 transition p-1" title="离开房间">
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
            <button
              onClick={handleToggleDnd}
              className={`px-3 py-1.5 text-sm rounded-lg transition ${
                dnd ? 'bg-amber-100 text-amber-700 font-medium' : 'text-gray-500 hover:text-primary-600'
              }`}
              title="勿扰模式只对你生效：开启后聊天区收起且不弹提醒，消息仍会保留，点击即可查看"
            >
              {dnd ? `🔕 勿扰中${!dndExpanded && dndUnread > 0 ? ` (${dndUnread})` : ''}` : '🔔 勿扰'}
            </button>
            <WhiteNoise />
            <button onClick={handleGoHome} className="px-3 py-1.5 text-sm text-gray-500 hover:text-primary-600 rounded-lg transition">🏠 主页</button>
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
            error.includes('休息') || error.includes('结束') || error.includes('完成') ? 'bg-green-500 text-white' :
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
              <p className="text-xs text-gray-400 mt-1">离开后你正在进行的个人计时会自动结束并结算专注时长</p>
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
            <Timer
              timerState={timerState}
              onStart={handleStartTimer}
              onStop={handleStopTimer}
              onCancel={handleCancelTimer}
              onPause={handlePauseTimer}
              onResume={handleResumeTimer}
            />
            <MemberList members={members} />
          </div>
          <div className="lg:col-span-2 h-[calc(100vh-10rem)]">
            <ChatBox
              messages={messages}
              onSend={handleSendMessage}
              dnd={dnd}
              dndExpanded={dndExpanded}
              unreadCount={dndUnread}
              onExpandDnd={handleExpandDnd}
              onCollapseDnd={handleCollapseDnd}
            />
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
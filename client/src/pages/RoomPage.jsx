import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import { whiteNoisePlayer, playChime } from '../utils/sounds';
import Timer from '../components/Timer';
import MemberList from '../components/MemberList';
import ChatBox from '../components/ChatBox';
import Leaderboard from '../components/Leaderboard';
import WhiteNoise from '../components/WhiteNoise';
import Icon, { cx } from '../components/Icon';
import { Avatar, Badge, Button, ConfirmDialog, Input, Modal, RoomTypeBadge } from '../components/ui';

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
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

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

  // 专注视图：Esc 退出 + 锁定页面滚动
  useEffect(() => {
    if (!focusMode) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setFocusMode(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [focusMode]);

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
      // 计时结束提示音：专注/倒计时完成播放上行提示音，休息结束播放下行提示音
      const msg = data.message || '';
      if (data.phase === 'resting' || msg.includes('倒计时结束')) {
        playChime('focusDone');
      } else if (msg.includes('休息时间结束')) {
        playChime('restDone');
      }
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

  const handleDeleteRoom = useCallback(() => {
    setShowDeleteConfirm(true);
  }, []);

  const confirmDeleteRoom = useCallback(async () => {
    setDeleting(true);
    try {
      await api.delete(`/rooms/${roomId}`);
      setShowDeleteConfirm(false);
      navigate('/lobby');
    } catch (err) {
      setShowDeleteConfirm(false);
      setError(err.response?.data?.error || '删除失败');
    } finally {
      setDeleting(false);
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
        <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-paper px-4">
          <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-brand-200/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-amber-200/30 blur-3xl" />
          <div className="relative w-full max-w-sm animate-scale-in rounded-2xl border border-ink-200/70 bg-cream p-7 shadow-lift">
            <div className="mb-5 flex justify-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
                <Icon name="key" className="h-6 w-6" />
              </span>
            </div>
            <h3 className="text-center text-xl font-bold tracking-tight text-ink-900">这是一间密码房</h3>
            <p className="mt-2 text-center text-sm leading-relaxed text-ink-400">
              输入房间密码后即可进入，向创建房间的朋友要一下密码。
            </p>
            <form onSubmit={submitPassword} className="mt-6 space-y-4">
              <Input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="请输入房间密码"
                maxLength={20}
                autoFocus
                icon="lock"
                error={joinPasswordError || undefined}
              />
              <div className="flex gap-2.5">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => navigate('/lobby')}>
                  返回大厅
                </Button>
                <Button type="submit" loading={fetching} className="flex-1">
                  {fetching ? '验证中...' : '进入房间'}
                </Button>
              </div>
            </form>
            <div className="mt-5 text-center">
              <Link to="/" className="text-xs text-ink-400 underline-offset-4 hover:text-ink-600 hover:underline">返回首页</Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-paper px-4">
        {fetching ? (
          <div className="flex flex-col items-center text-center animate-fade-in">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-200 bg-white text-brand-700 shadow-soft">
              <Icon name="bookOpen" className="h-6 w-6" />
            </span>
            <div className="mt-5 h-5 w-5 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
            <p className="mt-3 text-sm font-medium text-ink-700">正在加入房间...</p>
            <p className="mt-1 text-xs text-ink-400">稍等一下，正在为你留一个位置</p>
          </div>
        ) : (
          <div className="w-full max-w-sm rounded-2xl border border-ink-200/70 bg-cream p-7 text-center shadow-lift animate-scale-in">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600">
              <Icon name="alertCircle" className="h-6 w-6" />
            </div>
            <p className="text-lg font-semibold text-ink-900">无法加入房间</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-500">{fetchError || '房间可能已关闭或已满员'}</p>
            <div className="mt-6 flex justify-center gap-2.5">
              <Button variant="secondary" onClick={() => navigate('/home')}>回个人主页</Button>
              <Button onClick={() => navigate('/lobby')}>返回大厅</Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const isCreator = room.creator_id === user?.id;
  const errorTone = error.includes('重连') || error.includes('断开') || error.includes('失败') || error.includes('错误')
    ? 'border-rose-200 bg-rose-50 text-rose-700'
    : error.includes('休息') || error.includes('结束') || error.includes('完成')
    ? 'border-brand-200 bg-brand-50 text-brand-800'
    : 'border-amber-200 bg-amber-50 text-amber-800';
  const errorIcon = error.includes('重连') || error.includes('断开') ? 'wifiOff'
    : error.includes('休息') || error.includes('结束') || error.includes('完成') ? 'checkCircle' : 'info';

  const timerProps = {
    timerState,
    onStart: handleStartTimer,
    onStop: handleStopTimer,
    onCancel: handleCancelTimer,
    onPause: handlePauseTimer,
    onResume: handleResumeTimer,
  };

  // ==================== 专注视图（全屏纯计时） ====================
  if (focusMode) {
    return (
      <div className="fixed inset-0 z-[60] flex min-h-screen flex-col overflow-y-auto bg-paper">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-brand-200/30 blur-3xl" />
          <div className="absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-amber-200/30 blur-3xl" />
        </div>

        <div className="relative z-10 flex items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <LogoMarkSmall />
            <span className="truncate text-sm font-semibold text-ink-800">{room.name}</span>
            <RoomTypeBadge room={room} className="hidden sm:inline-flex" />
          </div>
          <div className="flex items-center gap-2">
            <WhiteNoise />
            <Button variant="secondary" size="sm" onClick={() => setFocusMode(false)}>
              <Icon name="minimize" className="h-4 w-4" />
              <span className="hidden sm:inline">退出专注视图</span>
              <kbd className="ml-1 hidden rounded border border-ink-200 bg-cream px-1.5 py-0.5 font-sans text-[10px] text-ink-400 md:inline">Esc</kbd>
            </Button>
          </div>
        </div>

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-10 pt-4">
          <p className="mb-6 flex items-center gap-2 text-xs text-ink-400">
            <span className={cx('h-1.5 w-1.5 rounded-full', connected ? 'bg-brand-500' : 'bg-amber-400')} />
            {connected ? '同屋的小伙伴也在各自专注' : '连接断开，正在重连...'}
            <span className="text-ink-200">·</span>
            房间里还有 {Math.max(0, members.length - 1)} 人
          </p>
          <div className="w-full max-w-md animate-slide-up">
            <Timer {...timerProps} large />
          </div>
          <p className="mt-7 text-xs text-ink-300">按 Esc 或点击右上角可返回房间</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-10">
      {/* 顶部导航 */}
      <nav className="sticky top-0 z-30 border-b border-ink-200/60 bg-paper/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handleLeave}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50 hover:text-ink-800"
              title="离开房间"
              aria-label="离开房间"
            >
              <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
            </button>
            <span className={cx(
              'hidden h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl sm:flex',
              room.has_password ? 'bg-amber-50 text-amber-700' : room.is_private ? 'bg-violet-50 text-violet-700' : 'bg-brand-50 text-brand-700'
            )}>
              <Icon name={room.has_password ? 'key' : room.is_private ? 'lock' : 'bookOpen'} className="h-[18px] w-[18px]" />
            </span>
            <h1 className="truncate text-[15px] font-bold tracking-tight text-ink-900 sm:text-base max-w-[120px] sm:max-w-[220px]">{room.name}</h1>
            <RoomTypeBadge room={room} className="hidden flex-shrink-0 md:inline-flex" />
            {!connected && (
              <Badge tone="rose" className="flex-shrink-0 animate-pulse">
                <Icon name="wifiOff" className="h-3 w-3" />
                重连中
              </Badge>
            )}
          </div>

          <div className="flex flex-shrink-0 items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setFocusMode(true)}
              className="px-2.5"
              title="进入专注视图：隐藏侧栏，只留下计时器（Esc 退出）"
            >
              <Icon name="maximize" className="h-4 w-4" />
              <span className="hidden md:inline">专注视图</span>
            </Button>
            <button
              type="button"
              onClick={handleToggleDnd}
              className={cx(
                'inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition',
                dnd
                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
              )}
              title="勿扰模式只对你生效：开启后聊天区收起且不弹提醒，消息仍会保留，点击即可查看"
            >
              <Icon name={dnd ? 'bellOff' : 'bell'} className="h-4 w-4" />
              <span className="hidden lg:inline">
                {dnd ? '勿扰中' : '勿扰'}
              </span>
              {dnd && !dndExpanded && dndUnread > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-none text-white">
                  {dndUnread > 99 ? '99+' : dndUnread}
                </span>
              )}
            </button>
            <WhiteNoise />
            <span className="mx-0.5 hidden h-5 w-px bg-ink-200 sm:block" />
            <button
              type="button"
              onClick={handleGoHome}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-ink-500 transition hover:border-ink-200 hover:bg-white"
              title="返回个人主页"
              aria-label="返回个人主页"
            >
              <Icon name="home" className="h-[18px] w-[18px]" />
            </button>
            {isCreator && (
              <button
                type="button"
                onClick={handleDeleteRoom}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-rose-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                title="删除房间"
                aria-label="删除房间"
              >
                <Icon name="trash" className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* 顶部提示条（socket 错误 / 计时阶段提示） */}
      {error && (
        <div className="fixed left-1/2 top-20 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-slide-up">
          <div className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-medium shadow-lift', errorTone)}>
            <Icon name={errorIcon} className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span className="flex-1 leading-snug">{error}</span>
          </div>
        </div>
      )}

      {/* 离开确认弹窗 */}
      <Modal
        open={showLeaveConfirm}
        onClose={handleCancelLeave}
        title="离开房间"
        maxWidth="max-w-sm"
        footer={
          <>
            <Button variant="secondary" onClick={handleCancelLeave}>留下</Button>
            <Button variant="danger" onClick={handleConfirmLeave}>离开</Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <Icon name="logOut" className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm leading-relaxed text-ink-600">
              确定要离开 <span className="font-semibold text-ink-900">「{room.name}」</span> 吗？
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-400">
              离开后你正在进行的个人计时会自动结束并结算专注时长。
            </p>
          </div>
        </div>
        {isCreator && members.length > 1 && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800">
            <Icon name="info" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            你是房主，离开后房主将自动转让给最早加入的成员。
          </div>
        )}
      </Modal>

      {/* 删除房间确认弹窗 */}
      <ConfirmDialog
        open={showDeleteConfirm}
        title="删除房间"
        description={`确定要删除「${room.name}」吗？房间内的成员会被移出，个人专注记录会保留，此操作不可撤销。`}
        confirmText="确认删除"
        loading={deleting}
        onConfirm={confirmDeleteRoom}
        onCancel={() => { if (!deleting) setShowDeleteConfirm(false); }}
      />

      <main className="mx-auto max-w-[1400px] px-4 py-5 sm:py-6">
        <div className="grid gap-5 lg:grid-cols-12">
          {/* 左列：计时器 + 成员 */}
          <div className="space-y-5 lg:col-span-3">
            <Timer {...timerProps} />
            <MemberList members={members} />
          </div>

          {/* 中列：聊天 */}
          <div className="lg:col-span-6">
            <div className="h-[62vh] min-h-[420px] lg:h-[calc(100vh-7.5rem)] lg:min-h-[520px]">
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
          </div>

          {/* 右列：排行榜 + 房间信息 */}
          <div className="space-y-5 lg:col-span-3">
            <Leaderboard leaderboard={leaderboard} />

            <div className="surface p-5">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink-700">
                <Icon name="info" className="h-4 w-4 text-brand-700" />
                房间信息
              </h3>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-ink-400">创建者</span>
                  <span className="flex min-w-0 items-center gap-2 font-medium text-ink-800">
                    <Avatar nickname={room.creator_nickname} size="xs" className="ring-0" />
                    <span className="truncate">{room.creator_nickname}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">房间人数</span>
                  <span className="font-medium text-ink-800 tabular-nums">{members.length} / 8</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">房间类型</span>
                  <RoomTypeBadge room={room} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">计时方式</span>
                  <span className="font-medium text-ink-800">各自独立</span>
                </div>
              </div>
              <div className="mt-4 rounded-xl bg-cream/70 px-3.5 py-3 text-xs leading-relaxed text-ink-400">
                这里不是统一作息的教室：每个人按自己的节奏开始、暂停和结束，互不影响。
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function LogoMarkSmall() {
  return (
    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-brand-800 text-cream">
      <Icon name="bookOpen" className="h-4 w-4" />
    </span>
  );
}
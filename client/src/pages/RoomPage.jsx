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
import { useToast } from '../components/Toast';

const LS_ACTIVITY = 'vsr_last_activity';
const LS_ACTIVITY_VISIBLE = 'vsr_activity_visible';

const INITIAL_TIMER = {
  mode: 'pomodoro', phase: 'idle', pausedPhase: null, pausedReason: null,
  remaining: 25 * 60, elapsed: 0, totalDuration: 25 * 60,
  focusDuration: 25 * 60, breakDuration: 5 * 60,
  activity: null, activityVisible: true, taskId: null, taskTitle: null, taskSubject: null,
};

function todayCST() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function readLastActivity() {
  try { return localStorage.getItem(LS_ACTIVITY) || ''; } catch { return ''; }
}

function readActivityVisible() {
  try { return localStorage.getItem(LS_ACTIVITY_VISIBLE) !== '0'; } catch { return true; }
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

function RoomInfoPanel({ room, members, isCreator, copiedKey, onCopy, onInviteFriend, onReset }) {
  const inviteUrl = room.invite_token ? `${window.location.origin}/invite/${room.invite_token}` : '';
  return (
    <div className="surface p-5">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink-700">
        <Icon name="info" className="h-4 w-4 text-brand-700" />
        房间信息与邀请
      </h3>

      <div className="rounded-xl border border-ink-200/70 bg-cream/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] text-ink-400">房间码</p>
            <p className="mt-0.5 font-mono text-xl font-bold tracking-[0.2em] text-brand-800">{room.room_code}</p>
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            <Button variant="secondary" size="xs" onClick={() => onCopy(room.room_code, '房间码', 'code')}>
              <Icon name={copiedKey === 'code' ? 'check' : 'link'} className="h-3 w-3" />{copiedKey === 'code' ? '已复制' : '复制'}
            </Button>
            {isCreator && (
              <button type="button" onClick={() => onReset('code')} className="rounded-lg px-1.5 py-1 text-[11px] text-ink-400 transition hover:bg-white hover:text-amber-700" title="重置房间码，旧房间码立即失效">
                重置
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-400">把房间码发给朋友，在大厅输入 6 位房间码就能找到这间房。{room.has_password ? '密码房加入时需要密码。' : ''}</p>
      </div>

      {isCreator && inviteUrl && (
        <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
            <Icon name="crown" className="h-3.5 w-3.5" />房主免密邀请链接
          </div>
          <p className="mt-1.5 break-all rounded-lg border border-amber-200/60 bg-white/70 px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-ink-600">{inviteUrl}</p>
          <div className="mt-2 flex items-center gap-2">
            <Button variant="secondary" size="xs" onClick={() => onCopy(inviteUrl, '邀请链接', 'link')} className="border-amber-200">
              <Icon name={copiedKey === 'link' ? 'check' : 'link'} className="h-3 w-3" />{copiedKey === 'link' ? '已复制' : '复制邀请链接'}
            </Button>
            <button type="button" onClick={() => onReset('link')} className="rounded-lg px-1.5 py-1 text-[11px] text-amber-700 underline-offset-2 hover:underline">
              重置链接
            </button>
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-amber-700/80">
            {room.has_password ? '这是密码房：只有房主发出的这份邀请链接 / 邀请可以免密进入。' : '朋友打开链接可直接加入房间。'}重置后旧链接立即失效。
          </p>
        </div>
      )}

      {!isCreator && room.has_password && (
        <p className="mt-3 rounded-xl bg-amber-50/70 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
          这是一间密码房：你可以把房间码或房间链接发给好友，对方加入时需要输入房间密码；只有房主发出的定向邀请或邀请链接可以免密进入。
        </p>
      )}

      <Button variant="soft" size="sm" className="mt-3 w-full" onClick={onInviteFriend}>
        <Icon name="users" className="h-3.5 w-3.5" />邀请好友进房间
      </Button>

      <div className="mt-4 space-y-3 border-t border-ink-100 pt-3.5 text-sm">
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
  );
}

export default function RoomPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { getSocket, connected } = useSocket();
  const toast = useToast();

  // ✅ 从路由 state 获取房间数据（创建/加入时传入，跳过 HTTP join）
  const passedRoom = location.state?.roomData || null;
  const [room, setRoom] = useState(passedRoom);
  const [members, setMembers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [timerState, setTimerState] = useState(INITIAL_TIMER);
  const [error, setError] = useState('');
  const [httpJoinNeeded] = useState(!passedRoom);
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

  // 正在做什么（专注内容）与今日任务
  const [activity, setActivity] = useState(() => readLastActivity());
  const [activityVisible, setActivityVisible] = useState(() => readActivityVisible());
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [activityDirty, setActivityDirty] = useState(false);
  const [activitySaving, setActivitySaving] = useState(false);
  const [todayTasks, setTodayTasks] = useState([]);

  // 移动端布局状态
  const [mobileTab, setMobileTab] = useState('timer');
  const [chatUnread, setChatUnread] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  // 邀请好友 / 房间码与链接
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friendsList, setFriendsList] = useState([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [inviteSelected, setInviteSelected] = useState(null);
  const [inviteMsg, setInviteMsg] = useState('');
  const [inviteSending, setInviteSending] = useState(false);
  const [sentInviteIds, setSentInviteIds] = useState([]);
  const [copiedKey, setCopiedKey] = useState('');
  const [resetConfirm, setResetConfirm] = useState(null);

  // Wake Lock：专注时尽量让屏幕保持常亮（不支持则降级隐藏提示）
  const [wakeState, setWakeState] = useState(() => (
    typeof navigator !== 'undefined' && 'wakeLock' in navigator ? 'inactive' : 'unsupported'
  ));
  const wakeLockRef = useRef(null);

  const errorTimerRef = useRef(null);
  const socketRef = useRef(null);
  const joinedRoomIdRef = useRef(null);
  const leaveTimerRef = useRef(null);
  const passwordRef = useRef(location.state?.password || '');
  const dndRef = useRef(dnd);
  const dndExpandedRef = useRef(dndExpanded);
  const mobileTabRef = useRef(mobileTab);
  const activitySavingTimerRef = useRef(null);
  const hasRoom = !!room;

  useEffect(() => { dndRef.current = dnd; }, [dnd]);
  useEffect(() => { dndExpandedRef.current = dndExpanded; }, [dndExpanded]);
  useEffect(() => {
    mobileTabRef.current = mobileTab;
    if (mobileTab === 'chat') setChatUnread(0);
  }, [mobileTab]);

  // 本地记住上次填写的「正在做什么」与可见性，下次默认带出
  useEffect(() => {
    try { localStorage.setItem(LS_ACTIVITY, activity || ''); } catch { /* ignore */ }
  }, [activity]);
  useEffect(() => {
    try { localStorage.setItem(LS_ACTIVITY_VISIBLE, activityVisible ? '1' : '0'); } catch { /* ignore */ }
  }, [activityVisible]);

  // 加载今日任务（来自个人学习计划）
  useEffect(() => {
    let cancelled = false;
    api.get('/plans')
      .then((res) => {
        if (cancelled) return;
        const today = res.data.today || todayCST();
        const tasks = (res.data.tasks || []).filter((t) => t.planDate === today);
        setTodayTasks(tasks);
      })
      .catch(() => { /* 计划加载失败不影响计时 */ });
    return () => { cancelled = true; };
  }, []);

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

  // ==================== Wake Lock ====================
  const focusingNow = timerState.phase === 'focusing';
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      setWakeState('unsupported');
      return undefined;
    }
    if (!focusingNow) {
      const prev = wakeLockRef.current;
      wakeLockRef.current = null;
      if (prev) prev.release().catch(() => {});
      setWakeState('inactive');
      return undefined;
    }
    let cancelled = false;
    const requestLock = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeState('active');
        sentinel.addEventListener('release', () => {
          if (!cancelled && wakeLockRef.current === sentinel) {
            wakeLockRef.current = null;
            setWakeState('inactive');
          }
        });
      } catch (err) {
        if (!cancelled) setWakeState('denied');
      }
    };
    requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !wakeLockRef.current) requestLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (sentinel) sentinel.release().catch(() => {});
    };
  }, [focusingNow]);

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
  useEffect(() => {
    if (!hasRoom) return;
    if (!connected) return;
    const socket = getSocket();
    if (!socket) return;

    socketRef.current = socket;
    const numericRoomId = parseInt(roomId, 10);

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

    const syncFromTimerSnapshot = (snap, { keepActivityIfEmpty = false } = {}) => {
      if (!snap) return;
      setTimerState((prev) => ({ ...prev, ...snap }));
      if (typeof snap.activity === 'string' && snap.activity) {
        setActivity(snap.activity);
      } else if (keepActivityIfEmpty) {
        setActivity((prev) => prev || readLastActivity());
      }
      if (typeof snap.activityVisible === 'boolean') setActivityVisible(snap.activityVisible);
      setSelectedTaskId(snap.taskId ? String(snap.taskId) : '');
      setActivityDirty(false);
      setActivitySaving(false);
    };

    const onRoomState = (data) => {
      setRoom(data.room);
      setMembers(data.members || []);
      setMessages(data.messages || []);
      if (data.timer) syncFromTimerSnapshot(data.timer, { keepActivityIfEmpty: true });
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
    const onMemberActivity = (data) => setMembers((prev) => prev.map((m) => (
      m.userId === data.userId ? { ...m, activity: data.activity, activityVisible: data.activityVisible } : m
    )));
    const onTimerStarted = (data) => {
      setTimerState((prev) => ({ ...prev, ...data }));
      if (typeof data.activity === 'string') setActivity(data.activity);
      if (typeof data.activityVisible === 'boolean') setActivityVisible(data.activityVisible);
      setSelectedTaskId(data.taskId ? String(data.taskId) : '');
      setActivityDirty(false);
      setActivitySaving(false);
    };
    const onTimerTick = (data) => setTimerState((prev) => ({ ...prev, ...data }));
    const onTimerActivityUpdated = (data) => {
      if (data) {
        setTimerState((prev) => ({ ...prev, ...data }));
        if (typeof data.activity === 'string') setActivity(data.activity);
        if (typeof data.activityVisible === 'boolean') setActivityVisible(data.activityVisible);
        setSelectedTaskId(data.taskId ? String(data.taskId) : '');
      }
      setActivitySaving(false);
      setActivityDirty(false);
      if (activitySavingTimerRef.current) { clearTimeout(activitySavingTimerRef.current); activitySavingTimerRef.current = null; }
    };
    const onPhaseChange = (data) => {
      setTimerState((prev) => ({ ...prev, phase: data.phase, pausedPhase: null, pausedReason: null }));
      showToast(data.message, data.message.includes('休息') ? 'success' : 'info');
      const msg = data.message || '';
      if (data.phase === 'resting' || msg.includes('倒计时结束')) {
        playChime('focusDone');
      } else if (msg.includes('休息时间结束')) {
        playChime('restDone');
      }
    };
    const onTimerCancelled = () => {
      setTimerState({ ...INITIAL_TIMER });
      setSelectedTaskId('');
      setActivityDirty(false);
      setActivitySaving(false);
    };
    const onChatMessage = (data) => {
      setMessages((prev) => [...prev, data]);
      if (data.userId === user?.id) return;
      const viewingChat = mobileTabRef.current === 'chat' && (!dndRef.current || dndExpandedRef.current);
      if (dndRef.current && !dndExpandedRef.current) {
        setDndUnread((n) => n + 1);
      }
      if (!viewingChat) setChatUnread((n) => n + 1);
    };
    const onSocketError = (data) => {
      setActivitySaving(false);
      showToast(data.message, 'error');
    };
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
    socket.on('member:activity', onMemberActivity);
    socket.on('members:update', setMembers);
    socket.on('timer:started', onTimerStarted);
    socket.on('timer:tick', onTimerTick);
    socket.on('timer:activityUpdated', onTimerActivityUpdated);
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
      socket.off('member:activity', onMemberActivity);
      socket.off('members:update', setMembers);
      socket.off('timer:started', onTimerStarted);
      socket.off('timer:tick', onTimerTick);
      socket.off('timer:activityUpdated', onTimerActivityUpdated);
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
      if (activitySavingTimerRef.current) {
        clearTimeout(activitySavingTimerRef.current);
        activitySavingTimerRef.current = null;
      }
    };
  }, [hasRoom, connected, roomId, getSocket]);

  // ==================== 离开 & 删除 ====================
  const leaveRoomAndGo = useCallback((path) => {
    if (socketRef.current?.connected) socketRef.current.emit('room:leave');
    whiteNoisePlayer.stop();
    navigate(path);
  }, [navigate]);

  const handleLeave = useCallback(() => { setShowLeaveConfirm(true); }, []);
  const handleConfirmLeave = useCallback(() => {
    setShowLeaveConfirm(false);
    leaveRoomAndGo('/lobby');
  }, [leaveRoomAndGo]);
  const handleCancelLeave = useCallback(() => { setShowLeaveConfirm(false); }, []);
  const handleGoHome = useCallback(() => { leaveRoomAndGo('/home'); }, [leaveRoomAndGo]);

  const handleDeleteRoom = useCallback(() => { setShowDeleteConfirm(true); }, []);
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

  // 真实离开页面（组件卸载）时才发送 room:leave；延迟到下一个宏任务保护 StrictMode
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
          api.post(`/rooms/${roomId}/leave`).catch(() => {});
        }
      }, 0);
    };
  }, [roomId]);

  // ==================== 勿扰模式 ====================
  const handleToggleDnd = useCallback(() => {
    setDnd((prev) => {
      const next = !prev;
      try { localStorage.setItem('vsr_dnd', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
    setDndExpanded(false);
    setDndUnread(0);
    setChatUnread(0);
  }, []);
  const handleExpandDnd = useCallback(() => {
    setDndExpanded(true);
    setDndUnread(0);
    setChatUnread(0);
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

  // ==================== 正在做什么：本地编辑 + 专注中实时同步 ====================
  const canServerEditActivity = timerState.phase === 'focusing'
    || (timerState.phase === 'paused' && timerState.pausedPhase === 'focusing');

  const pushActivityUpdate = (nextActivity, nextVisible, nextTaskId) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      toast.error('连接断开，正在做什么暂未同步');
      setActivitySaving(false);
      return;
    }
    setActivitySaving(true);
    setActivityDirty(false);
    socket.emit('timer:activity', {
      activity: String(nextActivity || '').trim().slice(0, 40),
      activityVisible: nextVisible !== false,
      taskId: nextTaskId ? Number(nextTaskId) : null,
    });
    if (activitySavingTimerRef.current) clearTimeout(activitySavingTimerRef.current);
    activitySavingTimerRef.current = setTimeout(() => {
      setActivitySaving(false);
      activitySavingTimerRef.current = null;
    }, 2200);
  };

  const handleActivityChange = (value) => {
    setActivity(value);
    if (selectedTaskId) {
      const task = todayTasks.find((t) => String(t.id) === selectedTaskId);
      if (!task || task.title !== value) setSelectedTaskId('');
    }
    if (canServerEditActivity) setActivityDirty(true);
  };

  const handleActivityBlur = () => {
    if (!canServerEditActivity || !activityDirty) return;
    pushActivityUpdate(activity, activityVisible, selectedTaskId);
  };

  const handleActivityVisibleChange = (nextVisible) => {
    setActivityVisible(nextVisible);
    if (canServerEditActivity) pushActivityUpdate(activity, nextVisible, selectedTaskId);
  };

  const handleTaskChange = (value) => {
    setSelectedTaskId(value);
    let nextActivity = activity;
    if (value) {
      const task = todayTasks.find((t) => String(t.id) === value);
      if (task) {
        nextActivity = task.title;
        setActivity(task.title);
      }
    }
    if (canServerEditActivity) {
      pushActivityUpdate(nextActivity, activityVisible, value);
    } else {
      setActivityDirty(false);
    }
  };

  // ==================== 邀请好友 / 复制 / 重置 ====================
  const handleCopy = async (text, label, key) => {
    try {
      await copyText(text);
      setCopiedKey(key);
      toast.success(`${label}已复制`);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch (err) {
      toast.error('复制失败，请手动长按复制');
    }
  };

  const openInviteModal = async () => {
    setMoreOpen(false);
    setInviteOpen(true);
    setInviteSelected(null);
    setInviteMsg('');
    setFriendsLoading(true);
    try {
      const res = await api.get('/friends');
      setFriendsList(res.data.friends || []);
    } catch (err) {
      toast.error(err.response?.data?.error || '加载好友列表失败');
    } finally {
      setFriendsLoading(false);
    }
  };

  const handleSendRoomInvite = async () => {
    if (!inviteSelected || !room) return;
    setInviteSending(true);
    try {
      await api.post(`/rooms/${room.id}/invites`, { inviteeId: inviteSelected.userId, message: inviteMsg.trim() });
      toast.success(`已邀请 ${inviteSelected.nickname} 进入「${room.name}」`);
      setSentInviteIds((prev) => (prev.includes(inviteSelected.userId) ? prev : [...prev, inviteSelected.userId]));
      setInviteOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.error || '发送邀请失败');
    } finally {
      setInviteSending(false);
    }
  };

  const executeReset = async () => {
    if (!resetConfirm || !room) return;
    try {
      if (resetConfirm === 'code') {
        const res = await api.post(`/rooms/${room.id}/room-code/reset`);
        setRoom((prev) => (prev ? { ...prev, room_code: res.data.room_code } : prev));
        toast.success('房间码已重置，旧房间码立即失效');
      } else {
        const res = await api.post(`/rooms/${room.id}/invite-link/reset`);
        setRoom((prev) => (prev ? { ...prev, invite_token: res.data.invite_token } : prev));
        toast.success('邀请链接已重置，旧链接立即失效');
      }
      setResetConfirm(null);
    } catch (err) {
      toast.error(err.response?.data?.error || '重置失败');
      setResetConfirm(null);
    }
  };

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
                <Button type="button" variant="secondary" className="flex-1" onClick={() => navigate('/lobby')}>返回大厅</Button>
                <Button type="submit" loading={fetching} className="flex-1">{fetching ? '验证中...' : '进入房间'}</Button>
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
    activity,
    activityVisible,
    taskId: selectedTaskId,
    tasks: todayTasks,
    onActivityChange: handleActivityChange,
    onActivityVisibleChange: handleActivityVisibleChange,
    onTaskChange: handleTaskChange,
    onActivityBlur: handleActivityBlur,
    activityDirty,
    activitySaving,
  };

  const inviteCandidates = friendsList.filter((f) => !(f.room && room && f.room.id === room.id));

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
          <p className="mb-5 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-400">
            <span className={cx('h-1.5 w-1.5 rounded-full', connected ? 'bg-brand-500' : 'bg-amber-400')} />
            {connected ? '同屋的小伙伴也在各自专注' : '连接断开，正在重连...'}
            <span className="text-ink-200">·</span>
            房间里还有 {Math.max(0, members.length - 1)} 人
            {wakeState === 'active' && (
              <>
                <span className="text-ink-200">·</span>
                <span className="inline-flex items-center gap-1 text-brand-700"><Icon name="eye" className="h-3 w-3" />屏幕常亮中</span>
              </>
            )}
          </p>
          <div className="w-full max-w-md animate-slide-up">
            <Timer {...timerProps} large />
          </div>
          <p className="mt-6 text-xs text-ink-300">按 Esc 或点击右上角可返回房间</p>
        </div>
      </div>
    );
  }

  // ==================== 离开 / 删除 / 重置 弹窗 ====================
  const dialogs = (
    <>
      {error && (
        <div className="fixed left-1/2 top-20 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-slide-up">
          <div className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-medium shadow-lift', errorTone)}>
            <Icon name={errorIcon} className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span className="flex-1 leading-snug">{error}</span>
          </div>
        </div>
      )}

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

      <ConfirmDialog
        open={showDeleteConfirm}
        title="删除房间"
        description={`确定要删除「${room.name}」吗？房间内的成员会被移出，个人专注记录会保留，此操作不可撤销。`}
        confirmText="确认删除"
        loading={deleting}
        onConfirm={confirmDeleteRoom}
        onCancel={() => { if (!deleting) setShowDeleteConfirm(false); }}
      />

      <ConfirmDialog
        open={Boolean(resetConfirm)}
        title={resetConfirm === 'code' ? '重置房间码' : '重置邀请链接'}
        description={
          resetConfirm === 'code'
            ? '重置后旧房间码立即失效，已经在大厅里的朋友需要用新房间码才能找到这间房。确定重置吗？'
            : '重置后旧的房主免密邀请链接立即失效，已经发出去的旧链接将无法再进入房间。确定重置吗？'
        }
        confirmText="确认重置"
        tone="primary"
        onConfirm={executeReset}
        onCancel={() => setResetConfirm(null)}
      />

      {/* 移动端「更多」 */}
      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="更多操作" maxWidth="max-w-sm">
        <div className="space-y-2">
          <button type="button" onClick={() => { setMoreOpen(false); setFocusMode(true); }} className="flex w-full items-center gap-3 rounded-xl border border-ink-200/70 bg-white px-4 py-3 text-left text-sm font-medium text-ink-700 transition hover:bg-cream">
            <Icon name="maximize" className="h-4 w-4 text-brand-700" />进入专注视图
          </button>
          <button type="button" onClick={() => { setMoreOpen(false); openInviteModal(); }} className="flex w-full items-center gap-3 rounded-xl border border-ink-200/70 bg-white px-4 py-3 text-left text-sm font-medium text-ink-700 transition hover:bg-cream">
            <Icon name="users" className="h-4 w-4 text-brand-700" />邀请好友进房间
          </button>
          <button type="button" onClick={() => { setMoreOpen(false); handleGoHome(); }} className="flex w-full items-center gap-3 rounded-xl border border-ink-200/70 bg-white px-4 py-3 text-left text-sm font-medium text-ink-700 transition hover:bg-cream">
            <Icon name="home" className="h-4 w-4 text-brand-700" />返回个人主页
          </button>
          <button type="button" onClick={() => { setMoreOpen(false); handleLeave(); }} className="flex w-full items-center gap-3 rounded-xl border border-rose-200/70 bg-white px-4 py-3 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50">
            <Icon name="logOut" className="h-4 w-4" />离开房间
          </button>
          {isCreator && (
            <button type="button" onClick={() => { setMoreOpen(false); handleDeleteRoom(); }} className="flex w-full items-center gap-3 rounded-xl border border-rose-200/70 bg-white px-4 py-3 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50">
              <Icon name="trash" className="h-4 w-4" />删除房间
            </button>
          )}
        </div>
      </Modal>

      {/* 邀请好友 */}
      <Modal
        open={inviteOpen}
        onClose={() => { if (!inviteSending) setInviteOpen(false); }}
        title="邀请好友进房间"
        description={`邀请好友进入「${room.name}」，邀请 7 天内有效`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)} disabled={inviteSending}>取消</Button>
            <Button onClick={handleSendRoomInvite} loading={inviteSending} disabled={!inviteSelected}>发送邀请</Button>
          </>
        }
      >
        {friendsLoading ? (
          <p className="py-6 text-center text-sm text-ink-400">正在加载好友列表...</p>
        ) : inviteCandidates.length === 0 ? (
          <p className="rounded-xl bg-cream px-4 py-5 text-center text-sm leading-relaxed text-ink-400">
            还没有可邀请的好友。先去「好友」页添加好友，再回来邀请 TA 一起自习吧。
          </p>
        ) : (
          <>
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5 touch-scroll">
              {inviteCandidates.map((f) => {
                const active = inviteSelected?.userId === f.userId;
                const sent = sentInviteIds.includes(f.userId);
                return (
                  <button
                    key={f.userId}
                    type="button"
                    onClick={() => setInviteSelected(f)}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                      active ? 'border-brand-300 bg-brand-50/70 ring-2 ring-brand-500/15' : 'border-ink-200/70 bg-white hover:bg-cream'
                    )}
                  >
                    <Avatar nickname={f.nickname} size="sm" className="ring-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink-800">{f.nickname}</span>
                      <span className="block truncate text-[11px] text-ink-400">
                        {f.status === 'focusing' ? '专注中' : f.status === 'resting' ? '休息中' : f.status === 'offline' ? '离线' : '在线'}
                        {sent ? ' · 已发送邀请' : ''}
                      </span>
                    </span>
                    {active && <Icon name="checkCircle" className="h-4 w-4 flex-shrink-0 text-brand-700" />}
                  </button>
                );
              })}
            </div>
            <div className="mt-4">
              <Input
                label="留言（可选）"
                value={inviteMsg}
                onChange={(e) => setInviteMsg(e.target.value)}
                placeholder="一起来这间自习室专注吧"
                maxLength={100}
              />
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-400">
              {room.has_password
                ? (isCreator ? '你是房主，你发出的邀请免密，对方接受后可直接进入。' : '这是密码房，你发出的邀请对方接受时需要输入房间密码。')
                : '这是公开房，对方接受邀请后可直接进入。'}
            </p>
          </>
        )}
      </Modal>
    </>
  );

  return (
    <>
      {/* ==================== 移动端布局（< md）：顶部紧凑栏 + 上半屏计时器 + 下半屏 3 Tab ==================== */}
      <div className="flex h-dvh flex-col overflow-hidden bg-paper md:hidden">
        <header className="flex h-14 flex-shrink-0 items-center justify-between gap-2 border-b border-ink-200/60 bg-paper/95 px-3 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={handleLeave}
              className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-500 transition active:bg-ink-50"
              title="离开房间"
              aria-label="离开房间"
            >
              <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-[15px] font-bold tracking-tight text-ink-900">{room.name}</h1>
                {!connected && <span className="h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-rose-500" title="重连中" />}
              </div>
              <button
                type="button"
                onClick={() => handleCopy(room.room_code, '房间码', 'code')}
                className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-brand-700"
              >
                <Icon name="key" className="h-3 w-3" />
                {room.room_code}
                <span className="font-sans font-normal tracking-normal text-ink-300">{copiedKey === 'code' ? '已复制' : '复制'}</span>
              </button>
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleToggleDnd}
              className={cx(
                'relative flex h-10 w-10 items-center justify-center rounded-xl border transition',
                dnd ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-ink-200 bg-white text-ink-500'
              )}
              title="勿扰模式：收起聊天区，新消息不打扰你"
              aria-label="勿扰模式"
            >
              <Icon name={dnd ? 'bellOff' : 'bell'} className="h-[18px] w-[18px]" />
              {dnd && !dndExpanded && dndUnread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold leading-none text-white">
                  {dndUnread > 99 ? '99+' : dndUnread}
                </span>
              )}
            </button>
            <WhiteNoise />
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-500 transition active:bg-ink-50"
              title="更多操作"
              aria-label="更多操作"
            >
              <Icon name="more" className="h-[18px] w-[18px]" />
            </button>
          </div>
        </header>

        {/* 上半屏固定：计时器 + 正在做什么 */}
        <div className="flex-shrink-0 px-3 pt-3">
          <div className="max-h-[58dvh] overflow-y-auto pb-1 touch-scroll">
            <Timer {...timerProps} />
          </div>
        </div>

        {/* 下半屏：3 Tab */}
        <div className="flex min-h-0 flex-1 flex-col">
          {mobileTab === 'timer' && (
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 touch-scroll">
              <div className="surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
                    <Icon name="checkCircle" className="h-4 w-4 text-brand-700" />今日任务
                  </h3>
                  <span className="text-[11px] text-ink-400">点一下就能带到「正在做什么」</span>
                </div>
                {todayTasks.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-cream px-3 py-3 text-center text-xs leading-relaxed text-ink-400">
                    今天还没有学习计划任务，可以直接在上方自由填写正在做什么，或回主页添加今日任务。
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-1">
                    {todayTasks.map((t) => {
                      const active = selectedTaskId === String(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleTaskChange(String(t.id))}
                          className={cx(
                            'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                            active ? 'border-brand-300 bg-brand-50/70' : 'border-transparent hover:bg-cream'
                          )}
                        >
                          <span className={cx(
                            'flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border',
                            t.status === 'done' ? 'border-brand-600 bg-brand-600 text-white' : active ? 'border-brand-600 text-brand-700' : 'border-ink-300 text-transparent'
                          )}>
                            <Icon name="check" className="h-3 w-3" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cx('block truncate text-sm', t.status === 'done' ? 'text-ink-400 line-through' : active ? 'font-medium text-brand-800' : 'text-ink-700')}>{t.title}</span>
                            <span className="mt-0.5 block text-[11px] text-ink-400">
                              {t.subject ? `${t.subject} · ` : ''}{t.estimatedMinutes > 0 ? `预计 ${t.estimatedMinutes} 分钟` : '未设预计时长'}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="mt-3 rounded-2xl border border-ink-200/70 bg-cream/60 px-4 py-3 text-xs leading-relaxed text-ink-400">
                <p className="flex items-start gap-1.5">
                  <Icon name="timer" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-brand-700" />
                  每个人一套独立计时，按自己的节奏开始、暂停和结束，互不影响。
                </p>
                {wakeState !== 'unsupported' && (
                  <p className="mt-2 flex items-start gap-1.5">
                    <Icon name="eye" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-brand-700" />
                    {wakeState === 'active'
                      ? '正在专注：已为你保持屏幕常亮。'
                      : wakeState === 'denied'
                      ? '当前浏览器没有允许屏幕常亮，计时和提醒仍会正常工作。'
                      : '开始专注后会自动尝试保持屏幕常亮（需浏览器支持，且页面保持可见）。'}
                  </p>
                )}
              </div>
            </div>
          )}

          {mobileTab === 'chat' && (
            <div className="min-h-0 flex-1 px-3 py-3">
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
          )}

          {mobileTab === 'room' && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 touch-scroll">
              <MemberList members={members} />
              <Leaderboard leaderboard={leaderboard} />
              <RoomInfoPanel
                room={room}
                members={members}
                isCreator={isCreator}
                copiedKey={copiedKey}
                onCopy={handleCopy}
                onInviteFriend={openInviteModal}
                onReset={setResetConfirm}
              />
            </div>
          )}
        </div>

        {/* 底部 3 Tab */}
        <nav className="flex-shrink-0 border-t border-ink-200/70 bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
          <div className="grid grid-cols-3">
            {[
              { key: 'timer', label: '计时', icon: 'timer' },
              { key: 'chat', label: '聊天', icon: 'message', badge: chatUnread + (dnd && !dndExpanded ? 0 : 0) },
              { key: 'room', label: '房间', icon: 'users' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMobileTab(tab.key)}
                className={cx(
                  'relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition',
                  mobileTab === tab.key ? 'text-brand-800' : 'text-ink-400 active:bg-ink-100/50'
                )}
              >
                <span className="relative">
                  <Icon name={tab.icon} className="h-5 w-5" />
                  {tab.key === 'chat' && (chatUnread > 0 || (dnd && !dndExpanded && dndUnread > 0)) && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white">
                      {(dnd && !dndExpanded ? dndUnread : chatUnread) > 99 ? '99+' : (dnd && !dndExpanded ? dndUnread : chatUnread)}
                    </span>
                  )}
                </span>
                {tab.label}
                {mobileTab === tab.key && <span className="absolute bottom-1 h-1 w-6 rounded-full bg-brand-700" />}
              </button>
            ))}
          </div>
        </nav>
      </div>

      {/* ==================== 桌面端布局（>= md）：顶部导航 + 三栏 ==================== */}
      <div className="hidden min-h-screen pb-10 md:block">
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
                'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl',
                room.has_password ? 'bg-amber-50 text-amber-700' : 'bg-brand-50 text-brand-700'
              )}>
                <Icon name={room.has_password ? 'key' : 'bookOpen'} className="h-[18px] w-[18px]" />
              </span>
              <h1 className="truncate text-base font-bold tracking-tight text-ink-900 max-w-[220px]">{room.name}</h1>
              <button
                type="button"
                onClick={() => handleCopy(room.room_code, '房间码', 'code')}
                className="hidden items-center gap-1 rounded-lg bg-cream px-2 py-1 font-mono text-[11px] font-semibold tracking-[0.14em] text-brand-800 transition hover:bg-brand-50 lg:inline-flex"
                title="复制房间码"
              >
                <Icon name="key" className="h-3 w-3" />{room.room_code}
              </button>
              <RoomTypeBadge room={room} className="hidden flex-shrink-0 md:inline-flex" />
              {!connected && (
                <Badge tone="rose" className="flex-shrink-0 animate-pulse">
                  <Icon name="wifiOff" className="h-3 w-3" />重连中
                </Badge>
              )}
              {wakeState === 'active' && (
                <Badge tone="green" className="hidden flex-shrink-0 lg:inline-flex">
                  <Icon name="eye" className="h-3 w-3" />屏幕常亮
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
                <span className="hidden lg:inline">专注视图</span>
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
                <span className="hidden lg:inline">{dnd ? '勿扰中' : '勿扰'}</span>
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

            {/* 右列：排行榜 + 房间信息与邀请 */}
            <div className="space-y-5 lg:col-span-3">
              <Leaderboard leaderboard={leaderboard} />
              <RoomInfoPanel
                room={room}
                members={members}
                isCreator={isCreator}
                copiedKey={copiedKey}
                onCopy={handleCopy}
                onInviteFriend={openInviteModal}
                onReset={setResetConfirm}
              />
            </div>
          </div>
        </main>
      </div>

      {dialogs}
    </>
  );
}

function LogoMarkSmall() {
  return (
    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-brand-800 text-cream">
      <Icon name="bookOpen" className="h-4 w-4" />
    </span>
  );
}
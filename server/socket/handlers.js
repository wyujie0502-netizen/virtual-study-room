const { stmts, toPublicRoom } = require('../db');
const { socketAuthMiddleware } = require('../middleware/auth');
const bcrypt = require('bcryptjs');

// ==================== 内存状态（单进程） ====================
// 每个用户一套独立的「个人计时器」：userId -> timer
const userTimers = new Map();
// 同一账号可能同时开多个标签页/设备：userId -> Set<socketId>
const userSockets = new Map();
// 用户当前所在房间：userId -> roomId
const userRooms = new Map();
// 进行中的个人专注会话（用于结算 focus_sessions）：userId -> session
const activeFocusSessions = new Map();

// 断线检测统一交给 Socket.IO 协议层 ping/pong（见 index.js 的 pingInterval/pingTimeout），
// 不再使用应用层 2s 心跳 + 5s 超时：后台标签页的 setInterval 会被浏览器节流，容易误判离线。
const MAX_ROOM_MEMBERS = 8;

const TIMER_MODE = {
  POMODORO: 'pomodoro',
  STOPWATCH: 'stopwatch',
  COUNTDOWN: 'countdown',
};

const DEFAULT_FOCUS = 25 * 60;
const DEFAULT_BREAK = 5 * 60;

// ==================== 在线状态工具 ====================

function addUserSocket(userId, socketId) {
  if (!userSockets.has(userId)) userSockets.set(userId, new Set());
  userSockets.get(userId).add(socketId);
}

// 返回 true 表示该用户已没有任何存活连接（真正离线）
function removeUserSocket(userId, socketId) {
  const set = userSockets.get(userId);
  if (!set) return true;
  set.delete(socketId);
  if (set.size === 0) {
    userSockets.delete(userId);
    return true;
  }
  return false;
}

function isUserOnline(userId) {
  const set = userSockets.get(userId);
  return !!set && set.size > 0;
}

// 「该用户此刻在线且在这个房间里」
function isInRoomOnline(userId, roomId) {
  return isUserOnline(userId) && userRooms.get(userId) === roomId;
}

// ==================== 个人计时器：数据结构与快照 ====================

function createIdleTimer(roomId) {
  return {
    mode: TIMER_MODE.POMODORO,
    phase: 'idle',            // idle | focusing | resting | paused
    pausedPhase: null,        // 暂停前的阶段：focusing | resting
    pausedReason: null,       // user | offline
    startedAt: null,
    roomId,
    focusDuration: DEFAULT_FOCUS,
    breakDuration: DEFAULT_BREAK,
    totalDuration: DEFAULT_FOCUS,
    remaining: DEFAULT_FOCUS,
    elapsed: 0,
    activity: '',             // 正在做什么（仅专注态对同房成员可见）
    activityVisible: true,    // 是否对同房成员展示具体内容
    taskId: null,             // 关联的每日任务（可空）
    taskTitle: null,
    taskSubject: null,
    intervalId: null,
  };
}

function getUserTimerState(userId, roomId) {
  let timer = userTimers.get(userId);
  if (!timer || timer.roomId !== roomId) {
    if (timer && timer.intervalId) clearInterval(timer.intervalId);
    timer = createIdleTimer(roomId);
    userTimers.set(userId, timer);
  }
  return timer;
}

function clearTimerInterval(timer) {
  if (timer && timer.intervalId) {
    clearInterval(timer.intervalId);
    timer.intervalId = null;
  }
}

function buildTimerSnapshot(timer) {
  const snap = {
    mode: timer.mode || TIMER_MODE.POMODORO,
    phase: timer.phase,
    pausedPhase: timer.pausedPhase || null,
    pausedReason: timer.pausedReason || null,
    activity: timer.activity || '',
    activityVisible: timer.activityVisible !== false,
    taskId: timer.taskId || null,
    taskTitle: timer.taskTitle || null,
    taskSubject: timer.taskSubject || null,
  };
  if (timer.mode === TIMER_MODE.STOPWATCH) {
    snap.elapsed = timer.elapsed || 0;
    snap.totalDuration = 0;
    snap.remaining = 0;
  } else if (timer.mode === TIMER_MODE.COUNTDOWN) {
    snap.remaining = timer.remaining;
    snap.totalDuration = timer.totalDuration;
    snap.elapsed = 0;
  } else {
    snap.remaining = timer.remaining;
    snap.totalDuration = timer.totalDuration;
    snap.focusDuration = timer.focusDuration || DEFAULT_FOCUS;
    snap.breakDuration = timer.breakDuration || DEFAULT_BREAK;
    snap.elapsed = 0;
  }
  return snap;
}

function emitToUser(io, userId, event, data) {
  io.to(`user:${userId}`).emit(event, data);
}

function broadcastToRoom(io, roomId, event, data, excludeSocketId) {
  if (excludeSocketId) {
    io.to(`room:${roomId}`).except(excludeSocketId).emit(event, data);
  } else {
    io.to(`room:${roomId}`).emit(event, data);
  }
}

function emitToRoom(io, roomId, event, data) {
  io.to(`room:${roomId}`).emit(event, data);
}

// ==================== 专注会话（focus_sessions 结算） ====================

function startFocusSession(userId, roomId, timer = null) {
  if (!activeFocusSessions.has(userId)) {
    const now = new Date().toISOString();
    activeFocusSessions.set(userId, {
      userId,
      roomId,
      startedAt: now,
      lastTickAt: now,
      accumulated: 0,
      taskId: timer?.taskId || null,
      taskTitle: timer?.taskTitle || null,
      subject: timer?.taskSubject || null,
      activity: timer?.activity || null,
    });
  } else if (timer) {
    const session = activeFocusSessions.get(userId);
    session.taskId = timer.taskId || session.taskId || null;
    session.taskTitle = timer.taskTitle || session.taskTitle || null;
    session.subject = timer.taskSubject || session.subject || null;
    session.activity = timer.activity || session.activity || null;
  }
}

function pauseFocusSession(userId) {
  const session = activeFocusSessions.get(userId);
  if (!session) return;
  const now = Date.now();
  const elapsed = Math.floor((now - new Date(session.lastTickAt).getTime()) / 1000);
  if (elapsed > 0) {
    session.accumulated = (session.accumulated || 0) + elapsed;
    session.lastTickAt = new Date(now).toISOString();
  }
}

// 从暂停/离线暂停恢复时调用：把 lastTickAt 重置为现在，暂停期间不计入专注时长
function resumeFocusSession(userId) {
  const session = activeFocusSessions.get(userId);
  if (session) session.lastTickAt = new Date().toISOString();
}

async function endFocusSession(userId, timer = null) {
  const session = activeFocusSessions.get(userId);
  if (!session) return;

  const now = new Date();
  const lastTick = new Date(session.lastTickAt);
  const accumulated = session.accumulated || 0;
  // 暂停 / 离线暂停期间不计时：lastTickAt 已在暂停时结算并冻结，结束时只补记仍 running 的部分
  const elapsed = timer?.phase === 'paused'
    ? 0
    : Math.floor((now.getTime() - lastTick.getTime()) / 1000);
  const totalSeconds = accumulated + Math.max(0, elapsed);

  if (totalSeconds >= 10) {
    await stmts.insertFocusSession(
      session.userId,
      session.roomId,
      session.startedAt,
      now.toISOString(),
      totalSeconds,
      timer?.taskId ?? session.taskId ?? null,
      timer?.taskTitle ?? session.taskTitle ?? null,
      timer?.taskSubject ?? session.subject ?? null,
      (timer?.activity ?? session.activity ?? '').trim() || null
    );
  }

  activeFocusSessions.delete(userId);
}

// ==================== 成员与排行榜 ====================

async function getMembersForRoom(roomId) {
  const members = await stmts.findRoomMembers(roomId);
  return members.map((m) => {
    const timer = userTimers.get(m.user_id);
    const focusingHere = m.status === 'focusing' && timer && timer.roomId === roomId && timer.phase === 'focusing';
    const visible = focusingHere && timer.activityVisible !== false;
    return {
      userId: m.user_id,
      nickname: m.nickname,
      status: m.status,
      isOnline: isInRoomOnline(m.user_id, roomId),
      activity: visible && timer.activity ? timer.activity : null,
      activityVisible: timer ? timer.activityVisible !== false : true,
    };
  });
}

async function getLeaderboardData(roomId) {
  const leaderboard = await stmts.getRoomFocusLeaderboard(roomId);
  return leaderboard.map((entry, index) => ({
    rank: index + 1,
    userId: entry.user_id,
    nickname: entry.nickname,
    totalSeconds: entry.total_seconds,
    totalMinutes: Math.floor(entry.total_seconds / 60),
    displayTime: formatTime(entry.total_seconds),
  }));
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

// 更新某成员状态（focusing / resting / offline）并广播给房间
async function updateUserStatus(io, userId, roomId, status) {
  await stmts.updateMemberStatus(status, roomId, userId);
  broadcastToRoom(io, roomId, 'member:status', {
    userId,
    status,
    isOnline: status !== 'offline',
  });
  broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
  // 通知好友列表刷新在线/专注状态（只发失效信号，不携带任何隐私数据）
  io.emit('social:refresh', { reason: 'presence' });
}

// ==================== 个人计时器：Tick 函数 ====================

function startTimerTick(io, userId, roomId, timer) {
  clearTimerInterval(timer);
  if (timer.mode === TIMER_MODE.STOPWATCH) {
    runStopwatchTick(io, userId, roomId, timer);
  } else if (timer.mode === TIMER_MODE.COUNTDOWN) {
    runCountdownTick(io, userId, roomId, timer);
  } else if (timer.phase === 'resting') {
    // 番茄钟暂停在休息阶段，继续时要用休息阶段的 tick
    runRestTick(io, userId, roomId, timer);
  } else {
    runPomodoroTick(io, userId, roomId, timer);
  }
}

function runPomodoroTick(io, userId, roomId, timer) {
  timer.intervalId = setInterval(async () => {
    if (timer.phase !== 'focusing' || userRooms.get(userId) !== roomId) {
      clearTimerInterval(timer);
      return;
    }

    timer.remaining--;

    if (timer.remaining > 0) {
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
      return;
    }

    // 专注阶段结束 → 进入个人休息阶段
    clearTimerInterval(timer);
    await endFocusSession(userId, timer);
    timer.phase = 'resting';
    timer.pausedPhase = null;
    timer.pausedReason = null;
    timer.totalDuration = timer.breakDuration || DEFAULT_BREAK;
    timer.remaining = timer.totalDuration;

    emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
    emitToUser(io, userId, 'timer:phaseChange', {
      phase: 'resting',
      message: '专注时间结束，进入休息期！',
    });
    await updateUserStatus(io, userId, roomId, 'resting');
    emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));

    runRestTick(io, userId, roomId, timer);
  }, 1000);
}

function runRestTick(io, userId, roomId, timer) {
  timer.intervalId = setInterval(() => {
    if (timer.phase !== 'resting' || userRooms.get(userId) !== roomId) {
      clearTimerInterval(timer);
      return;
    }

    timer.remaining--;

    if (timer.remaining > 0) {
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
      return;
    }

    clearTimerInterval(timer);
    timer.phase = 'idle';
    timer.totalDuration = timer.focusDuration || DEFAULT_FOCUS;
    timer.remaining = timer.totalDuration;

    emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
    emitToUser(io, userId, 'timer:phaseChange', {
      phase: 'idle',
      message: '休息时间结束，可以开始下一轮番茄钟了',
    });
  }, 1000);
}

function runStopwatchTick(io, userId, roomId, timer) {
  timer.intervalId = setInterval(() => {
    if (timer.phase !== 'focusing' || userRooms.get(userId) !== roomId) {
      clearTimerInterval(timer);
      return;
    }

    timer.elapsed++;
    emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
  }, 1000);
}

function runCountdownTick(io, userId, roomId, timer) {
  timer.intervalId = setInterval(async () => {
    if (timer.phase !== 'focusing' || userRooms.get(userId) !== roomId) {
      clearTimerInterval(timer);
      return;
    }

    timer.remaining--;

    if (timer.remaining > 0) {
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
      return;
    }

    clearTimerInterval(timer);
    await endFocusSession(userId, timer);
    timer.phase = 'idle';
    timer.pausedPhase = null;
    timer.pausedReason = null;

    emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
    emitToUser(io, userId, 'timer:phaseChange', {
      phase: 'idle',
      message: '倒计时结束！本次专注已完成',
    });
    await updateUserStatus(io, userId, roomId, 'resting');
    emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
  }, 1000);
}

// 暂停个人计时器（reason: 'user' | 'offline'）
function pauseUserTimerForReason(userId, reason) {
  const timer = userTimers.get(userId);
  if (!timer) return null;
  if (timer.phase !== 'focusing' && timer.phase !== 'resting') return null;

  clearTimerInterval(timer);
  timer.pausedPhase = timer.phase;
  timer.phase = 'paused';
  timer.pausedReason = reason;

  if (timer.pausedPhase === 'focusing') {
    pauseFocusSession(userId);
  }
  return timer;
}

// 离线暂停的计时器在重连/回到房间时自动继续（暂停期间不计时）
function resumeOfflinePausedTimer(io, userId, roomId, timer) {
  if (!timer || timer.phase !== 'paused' || timer.pausedReason !== 'offline') return false;
  const resumePhase = timer.pausedPhase || 'focusing';
  timer.phase = resumePhase;
  timer.pausedPhase = null;
  timer.pausedReason = null;

  if (resumePhase === 'focusing') {
    if (!activeFocusSessions.has(userId)) startFocusSession(userId, roomId, timer);
    else resumeFocusSession(userId);
  }
  startTimerTick(io, userId, roomId, timer);
  return true;
}

// 停止并清除个人计时器（取消/停止/离开房间时），结算本次专注
async function clearAndSettleUserTimer(userId) {
  const timer = userTimers.get(userId);
  if (timer) {
    clearTimerInterval(timer);
    userTimers.delete(userId);
  }
  await endFocusSession(userId, timer);
}

// ==================== 离线处理 ====================

// 某用户的连接已全部断开：标记离线，并冻结其个人计时器（重连后继续）
async function handleUserOffline(io, userId) {
  const roomId = userRooms.get(userId);
  userSockets.delete(userId);
  if (!roomId) return;

  pauseUserTimerForReason(userId, 'offline');

  await stmts.updateMemberStatus('offline', roomId, userId);
  emitToRoom(io, roomId, 'member:status', {
    userId,
    status: 'offline',
    isOnline: false,
  });
  emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
  io.emit('social:refresh', { reason: 'presence' });
}

// ==================== 离开房间 ====================

async function handleLeaveRoom(io, socket, userId, roomId) {
  const room = await stmts.findRoomById(roomId);

  // 房主离开 → 转让给最早加入的其他成员
  if (room && room.creator_id === userId) {
    const nextMember = await stmts.findEarliestMemberExcept(roomId, userId);
    if (nextMember) {
      await stmts.updateRoomCreator(roomId, nextMember.user_id);
      emitToRoom(io, roomId, 'room:ownerChanged', {
        oldOwnerId: userId,
        newOwnerId: nextMember.user_id,
        newOwnerNickname: nextMember.nickname,
        message: `房主已转让给 ${nextMember.nickname}`,
      });
      const updatedRoom = await stmts.findRoomById(roomId);
      if (updatedRoom) {
        emitToRoom(io, roomId, 'room:updated', { room: toPublicRoom(updatedRoom) });
      }
    }
  }

  socket.leave(`room:${roomId}`);
  userRooms.delete(userId);

  // 结束个人计时并结算专注时长
  await clearAndSettleUserTimer(userId);

  // 真正删除成员记录（而不是只改 offline），避免「幽灵成员」继续占 8 人名额
  await stmts.deleteRoomMember(roomId, userId);

  broadcastToRoom(io, roomId, 'member:left', { userId });
  broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
  emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));

  const { count } = await stmts.countRoomMembers(roomId);
  if (count === 0) {
    await stmts.archiveRoom(roomId);
  }

  io.emit('rooms:changed', { roomId });
  io.emit('social:refresh', { reason: 'presence' });
}

// 房主视角房间视图：额外返回专属邀请令牌（仅房主可见）
function roomViewFor(room, userId) {
  const pub = toPublicRoom(room);
  if (room && room.creator_id === userId && room.invite_token) {
    pub.invite_token = room.invite_token;
  }
  return pub;
}

// 供 HTTP 路由查询好友在线状态 / 当前所在房间（不返回「正在做什么」）
async function getUserPresenceSnapshot(userId) {
  const online = isUserOnline(userId);
  if (!online) return { online: false, status: 'offline', room: null };
  const roomId = userRooms.get(userId);
  if (!roomId) return { online: true, status: 'online', room: null };
  const room = await stmts.findRoomById(roomId);
  if (!room) return { online: true, status: 'online', room: null };
  const timer = userTimers.get(userId);
  const focusing = timer && timer.roomId === roomId && timer.phase === 'focusing';
  return {
    online: true,
    status: focusing ? 'focusing' : 'resting',
    room: {
      id: room.id,
      name: room.name,
      room_code: room.room_code,
      is_private: room.is_private,
      has_password: room.password_hash ? 1 : 0,
    },
  };
}

// ==================== 主处理函数 ====================

function setupSocketHandlers(io) {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    const userId = socket.user.id;
    console.log(`[连接] 用户 ${socket.user.nickname} (ID:${userId}) 已连接`);

    addUserSocket(userId, socket.id);
    socket.join(`user:${userId}`); // 个人计时事件只发给本人（含其所有标签页）

    // ==================== 加入房间 ====================
    socket.on('room:join', async (data) => {
      const { roomId, password } = data || {};
      if (roomId == null) return;

      const room = await stmts.findRoomById(roomId);
      if (!room) {
        return socket.emit('error', { message: '房间不存在' });
      }

      const isAdmin = socket.user.is_admin === 1;

      // 检查是否已是成员（已通过 HTTP 加入的不再验证密码）
      const existing = await stmts.findRoomMember(roomId, userId);

      if (!existing) {
        // 私密房间权限检查
        if (room.is_private) {
          // 有密码的私密房间：验证密码（管理员跳过）
          if (room.password_hash && !isAdmin) {
            if (!password || !bcrypt.compareSync(password, room.password_hash)) {
              return socket.emit('error', { message: '房间密码错误' });
            }
          }
          // 无密码的私密房间：仅创建者
          if (!room.password_hash && room.creator_id !== userId && !isAdmin) {
            return socket.emit('error', { message: '无权加入该房间' });
          }
        }

        // 上限 8 人：单条 SQL 内完成计数 + 插入，并发下也不会超员
        const inserted = await stmts.insertRoomMemberIfSpace(roomId, userId, 'resting', MAX_ROOM_MEMBERS);
        if (!inserted.changes) {
          return socket.emit('error', { message: '房间已满（上限 8 人）' });
        }

        // 新成员：清掉可能残留的个人计时器，从空闲开始
        await clearAndSettleUserTimer(userId);
      }

      // 若之前在别的房间，先按「离开旧房间」完整清理（含转让房主、删成员记录等）
      const prevRoomId = userRooms.get(userId);
      if (prevRoomId && prevRoomId !== roomId) {
        await handleLeaveRoom(io, socket, userId, prevRoomId);
      }

      socket.join(`room:${roomId}`);
      userRooms.set(userId, roomId);
      addUserSocket(userId, socket.id);

      // 获取个人计时器；如果是断线后回到房间，把离线期间冻结的计时器继续
      const timer = getUserTimerState(userId, roomId);
      await resumeOfflinePausedTimer(io, userId, roomId, timer);

      const restoreStatus = timer.phase === 'focusing' ? 'focusing' : 'resting';
      await stmts.updateMemberStatus(restoreStatus, roomId, userId);
      if (timer.phase === 'focusing' && !activeFocusSessions.has(userId)) {
        startFocusSession(userId, roomId, timer);
      }

      const members = await getMembersForRoom(roomId);
      const messages = (await stmts.findRecentMessages(roomId)).reverse();

      socket.emit('room:state', {
        room: roomViewFor(room, userId),
        members,
        messages,
        timer: buildTimerSnapshot(timer),
        leaderboard: await getLeaderboardData(roomId),
      });

      broadcastToRoom(io, roomId, 'member:joined', {
        userId,
        nickname: socket.user.nickname,
        status: restoreStatus,
      });
      broadcastToRoom(io, roomId, 'member:status', {
        userId,
        status: restoreStatus,
        isOnline: true,
      });
      broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
      io.emit('social:refresh', { reason: 'presence' });

      if (!existing) io.emit('rooms:changed', { roomId });
    });

    // ==================== 离开房间 ====================
    socket.on('room:leave', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;
      await handleLeaveRoom(io, socket, userId, roomId);
    });

    // ==================== 个人计时器：启动 ====================
    socket.on('timer:start', async (data = {}) => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getUserTimerState(userId, roomId);
      if (timer.phase !== 'idle') {
        return socket.emit('error', { message: '你已有计时在进行中' });
      }

      const mode = data.mode || TIMER_MODE.POMODORO;
      if (!Object.values(TIMER_MODE).includes(mode)) {
        return socket.emit('error', { message: '无效的计时模式' });
      }

      // 正在做什么 / 关联任务：开始计时前可选任务或自由填写
      let activity = typeof data.activity === 'string' ? data.activity.trim() : '';
      if (activity.length > 40) activity = activity.slice(0, 40);
      let taskId = null;
      let taskTitle = null;
      let taskSubject = null;
      if (data.taskId != null && data.taskId !== '') {
        const task = await stmts.findTaskById(Number(data.taskId), userId);
        if (!task) {
          return socket.emit('error', { message: '所选任务不存在或已删除' });
        }
        taskId = task.id;
        taskTitle = task.title;
        taskSubject = task.subject || null;
        if (!activity) activity = task.title;
      }
      // 未显式传 activity 时，默认沿用上一次计时填写的内容
      if (!activity && typeof data.activity !== 'string') {
        activity = timer.activity || '';
      }

      timer.mode = mode;
      timer.phase = 'focusing';
      timer.pausedPhase = null;
      timer.pausedReason = null;
      timer.startedAt = new Date().toISOString();
      timer.activity = activity;
      timer.activityVisible = data.activityVisible !== false;
      timer.taskId = taskId;
      timer.taskTitle = taskTitle;
      timer.taskSubject = taskSubject;

      if (mode === TIMER_MODE.STOPWATCH) {
        timer.elapsed = 0;
        timer.totalDuration = 0;
        timer.remaining = 0;
      } else if (mode === TIMER_MODE.COUNTDOWN) {
        const duration = Math.min(Math.max(parseInt(data.duration) || DEFAULT_FOCUS, 60), 7200);
        timer.totalDuration = duration;
        timer.remaining = duration;
        timer.elapsed = 0;
      } else {
        const focusMin = Math.min(Math.max(parseInt(data.focusDuration) || 25, 5), 60);
        const breakMin = Math.min(Math.max(parseInt(data.breakDuration) || 5, 1), 30);
        timer.focusDuration = focusMin * 60;
        timer.breakDuration = breakMin * 60;
        timer.totalDuration = timer.focusDuration;
        timer.remaining = timer.focusDuration;
        timer.elapsed = 0;
      }

      startFocusSession(userId, roomId, timer);
      await updateUserStatus(io, userId, roomId, 'focusing');
      startTimerTick(io, userId, roomId, timer);

      const modeLabel = mode === TIMER_MODE.STOPWATCH ? '正计时' :
        mode === TIMER_MODE.COUNTDOWN ? '倒计时' : '番茄钟';

      emitToUser(io, userId, 'timer:started', {
        ...buildTimerSnapshot(timer),
        message: `你启动了${modeLabel}`,
      });
    });

    // ==================== 个人计时器：暂停 / 继续 ====================
    socket.on('timer:pause', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getUserTimerState(userId, roomId);
      if (timer.phase !== 'focusing' && timer.phase !== 'resting') {
        return socket.emit('error', { message: '当前没有进行中的计时' });
      }

      const wasFocusing = timer.phase === 'focusing';
      pauseUserTimerForReason(userId, 'user');
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
      if (wasFocusing) {
        await updateUserStatus(io, userId, roomId, 'resting');
      }
    });

    socket.on('timer:resume', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getUserTimerState(userId, roomId);
      if (timer.phase !== 'paused') {
        return socket.emit('error', { message: '计时器当前未暂停' });
      }

      const resumePhase = timer.pausedPhase || 'focusing';
      timer.phase = resumePhase;
      timer.pausedPhase = null;
      timer.pausedReason = null;

      if (resumePhase === 'focusing') {
        if (!activeFocusSessions.has(userId)) startFocusSession(userId, roomId, timer);
        else resumeFocusSession(userId);
        await updateUserStatus(io, userId, roomId, 'focusing');
      }
      startTimerTick(io, userId, roomId, timer);
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(timer));
    });

    // ==================== 个人计时器：结束正计时 ====================
    socket.on('timer:stop', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getUserTimerState(userId, roomId);
      const isStopwatchFocusing = timer.mode === TIMER_MODE.STOPWATCH && (
        timer.phase === 'focusing' || (timer.phase === 'paused' && timer.pausedPhase === 'focusing')
      );
      if (!isStopwatchFocusing) {
        return socket.emit('error', { message: '只有正计时模式可以手动结束' });
      }

      await clearAndSettleUserTimer(userId);
      const fresh = createIdleTimer(roomId);
      userTimers.set(userId, fresh);
      await updateUserStatus(io, userId, roomId, 'resting');

      emitToUser(io, userId, 'timer:cancelled', { message: '你结束了计时' });
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(fresh));
      emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
    });

    // ==================== 个人计时器：取消 ====================
    socket.on('timer:cancel', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getUserTimerState(userId, roomId);
      if (timer.phase === 'idle') {
        return socket.emit('error', { message: '计时器未在进行中' });
      }

      await clearAndSettleUserTimer(userId);
      const fresh = createIdleTimer(roomId);
      userTimers.set(userId, fresh);
      await updateUserStatus(io, userId, roomId, 'resting');

      emitToUser(io, userId, 'timer:cancelled', { message: '你取消了计时' });
      emitToUser(io, userId, 'timer:tick', buildTimerSnapshot(fresh));
      emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
    });

    // ==================== 个人计时器：修改「正在做什么」与可见性 ====================
    socket.on('timer:activity', async (data = {}) => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getUserTimerState(userId, roomId);
      const isFocusing = timer.phase === 'focusing' ||
        (timer.phase === 'paused' && timer.pausedPhase === 'focusing');
      if (!isFocusing) {
        return socket.emit('error', { message: '只有专注中才能修改正在做什么' });
      }

      let session = activeFocusSessions.get(userId);
      let nextTask;
      let hasTaskChange = false;
      // 专注中也可以切换关联任务；taskId 传空表示脱离任务、只保留自由填写的内容
      if (data.taskId !== undefined) {
        if (data.taskId) {
          nextTask = await stmts.findTaskById(Number(data.taskId), userId);
          if (!nextTask) {
            return socket.emit('error', { message: '所选任务不存在或已删除' });
          }
        } else {
          nextTask = null;
        }
        const nextTaskId = nextTask ? nextTask.id : null;
        hasTaskChange = (timer.taskId || null) !== nextTaskId;
        // 切换任务时先结算旧任务，再从当前时刻开启新分段，避免整段时长都归到最后一个任务。
        // endFocusSession 会识别 paused，暂停中切换也不会把暂停间隔算进去。
        if (hasTaskChange && session) {
          await endFocusSession(userId, timer);
          session = null;
        }
        timer.taskId = nextTaskId;
        timer.taskTitle = nextTask ? nextTask.title : null;
        timer.taskSubject = nextTask ? (nextTask.subject || null) : null;
        if (nextTask && typeof data.activity !== 'string' && !timer.activity) {
          timer.activity = nextTask.title;
        }
        if (session) {
          session.taskId = timer.taskId;
          session.taskTitle = timer.taskTitle;
          session.subject = timer.taskSubject;
        }
      }

      if (typeof data.activity === 'string') {
        let activity = data.activity.trim();
        if (activity.length > 40) activity = activity.slice(0, 40);
        timer.activity = activity;
        if (session) session.activity = activity;
      } else if (data.taskId && timer.activity && session) {
        session.activity = timer.activity;
      }
      if (typeof data.activityVisible === 'boolean') {
        timer.activityVisible = data.activityVisible;
      }
      if (hasTaskChange) {
        // 新分段从任务切换后的状态开始；若当前为暂停态，resumeFocusSession 会在继续时重置计时起点。
        startFocusSession(userId, roomId, timer);
      }

      const snapshot = buildTimerSnapshot(timer);
      emitToUser(io, userId, 'timer:activityUpdated', snapshot);
      broadcastToRoom(io, roomId, 'member:activity', {
        userId,
        activity: timer.phase === 'focusing' && timer.activityVisible !== false ? (timer.activity || null) : null,
        activityVisible: timer.activityVisible !== false,
      });
      broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
    });

    // ==================== 聊天消息（不再受计时器限制；勿扰是个人本地开关） ====================
    socket.on('chat:message', async (data = {}) => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const { content } = data;
      if (!content || content.trim().length === 0) return;
      if (content.trim().length > 500) {
        return socket.emit('error', { message: '消息内容过长（最多 500 字）' });
      }

      const result = await stmts.insertMessage(roomId, userId, content.trim());
      const message = {
        id: result.lastInsertRowid,
        roomId,
        userId,
        nickname: socket.user.nickname,
        content: content.trim(),
        createdAt: new Date().toISOString(),
      };

      broadcastToRoom(io, roomId, 'chat:message', message);
    });

    // ==================== 断开连接 ====================
    socket.on('disconnect', async () => {
      console.log(`[断开] 用户 ${socket.user.nickname} (ID:${userId}) 连接 ${socket.id} 已断开`);

      // 同一账号可能还有其它标签页/设备在线：只有最后一个连接断开才算离线
      const wentOffline = removeUserSocket(userId, socket.id);
      if (!wentOffline) {
        const otherRoomId = userRooms.get(userId);
        if (otherRoomId) {
          broadcastToRoom(io, otherRoomId, 'members:update', await getMembersForRoom(otherRoomId));
        }
        return;
      }

      await handleUserOffline(io, userId);
    });

    // ==================== 重连恢复 ====================
    socket.on('room:reconnect', async (data) => {
      const { roomId } = data || {};
      if (roomId == null) return;

      const room = await stmts.findRoomById(roomId);
      if (!room) return;

      const member = await stmts.findRoomMember(roomId, userId);
      if (!member) return;

      addUserSocket(userId, socket.id);
      socket.join(`room:${roomId}`);
      userRooms.set(userId, roomId);

      const timer = getUserTimerState(userId, roomId);
      await resumeOfflinePausedTimer(io, userId, roomId, timer);

      const restoreStatus = timer.phase === 'focusing' ? 'focusing' : 'resting';
      await stmts.updateMemberStatus(restoreStatus, roomId, userId);
      if (timer.phase === 'focusing' && !activeFocusSessions.has(userId)) {
        startFocusSession(userId, roomId, timer);
      }

      socket.emit('room:state', {
        room: roomViewFor(room, userId),
        members: await getMembersForRoom(roomId),
        messages: (await stmts.findRecentMessages(roomId)).reverse(),
        timer: buildTimerSnapshot(timer),
        leaderboard: await getLeaderboardData(roomId),
      });

      broadcastToRoom(io, roomId, 'member:status', {
        userId,
        status: restoreStatus,
        isOnline: true,
      });
      broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
      io.emit('social:refresh', { reason: 'presence' });
    });
  });

  // 房间排行榜每 10 秒刷新一次（只刷新当前有在线用户的房间）
  setInterval(async () => {
    const roomIds = new Set(userRooms.values());
    for (const roomId of roomIds) {
      try {
        const members = await getMembersForRoom(roomId);
        if (members.length === 0) continue;
        emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
      } catch (e) {
        // 房间可能已被删除，忽略
      }
    }
  }, 10000);

  // 兜底：每 10 秒清理一次「Map 里有记录但 socket 已全部断开」的用户（正常断线由 disconnect 事件处理）
  setInterval(() => {
    for (const [uid, socketIds] of [...userSockets.entries()]) {
      const hasLiveSocket = [...socketIds].some((sid) => {
        const s = io.sockets.sockets.get(sid);
        return s && s.connected;
      });
      if (!hasLiveSocket) {
        handleUserOffline(io, uid);
      }
    }
  }, 10000);
}

module.exports = { setupSocketHandlers, getUserPresenceSnapshot, roomViewFor };
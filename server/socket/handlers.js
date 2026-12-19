const { stmts, toPublicRoom } = require('../db');
const { socketAuthMiddleware } = require('../middleware/auth');
const bcrypt = require('bcryptjs');

// ==================== 房间状态存储（内存） ====================
const roomTimers = new Map();
// 同一账号可能同时开多个标签页/设备：userId -> Set<socketId>
const userSockets = new Map();
const userRooms = new Map();
const activeFocusSessions = new Map();

// 断线检测统一交给 Socket.IO 协议层 ping/pong（见 index.js 的 pingInterval/pingTimeout），
// 不再使用应用层 2s 心跳 + 5s 超时：后台标签页的 setInterval 会被浏览器节流，容易误判离线。
const MAX_ROOM_MEMBERS = 8;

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

// 计时模式
const TIMER_MODE = {
  POMODORO: 'pomodoro',
  STOPWATCH: 'stopwatch',
  COUNTDOWN: 'countdown',
};

// 默认时长（秒）
const DEFAULT_FOCUS = 25 * 60;
const DEFAULT_BREAK = 5 * 60;

// ==================== 工具函数 ====================

function buildTimerSnapshot(timer) {
  const snap = {
    mode: timer.mode || TIMER_MODE.POMODORO,
    phase: timer.phase,
    startedBy: timer.startedBy,
  };
  if (timer.mode === TIMER_MODE.STOPWATCH) {
    snap.elapsed = timer.elapsed || 0;
    snap.totalDuration = 0;
  } else if (timer.mode === TIMER_MODE.COUNTDOWN) {
    snap.remaining = timer.remaining;
    snap.totalDuration = timer.totalDuration;
  } else {
    snap.remaining = timer.remaining;
    snap.totalDuration = timer.totalDuration;
    snap.focusDuration = timer.focusDuration || DEFAULT_FOCUS;
    snap.breakDuration = timer.breakDuration || DEFAULT_BREAK;
  }
  return snap;
}

function getRoomTimerState(roomId) {
  if (!roomTimers.has(roomId)) {
    roomTimers.set(roomId, {
      mode: TIMER_MODE.POMODORO,
      phase: 'idle',
      startedBy: null,
      startedAt: null,
      focusDuration: DEFAULT_FOCUS,
      breakDuration: DEFAULT_BREAK,
      totalDuration: DEFAULT_FOCUS,
      remaining: DEFAULT_FOCUS,
      elapsed: 0,
      intervalId: null,
    });
  }
  return roomTimers.get(roomId);
}

function resetRoomTimer(roomId) {
  const timer = roomTimers.get(roomId);
  if (timer) {
    if (timer.intervalId) clearInterval(timer.intervalId);
    if (timer.leaderboardInterval) clearInterval(timer.leaderboardInterval);
  }
  roomTimers.set(roomId, {
    mode: TIMER_MODE.POMODORO,
    phase: 'idle',
    startedBy: null,
    startedAt: null,
    focusDuration: DEFAULT_FOCUS,
    breakDuration: DEFAULT_BREAK,
    totalDuration: DEFAULT_FOCUS,
    remaining: DEFAULT_FOCUS,
    elapsed: 0,
    intervalId: null,
  });
}

function startFocusSession(userId, roomId) {
  if (!activeFocusSessions.has(userId)) {
    activeFocusSessions.set(userId, {
      userId,
      roomId,
      startedAt: new Date().toISOString(),
      lastTickAt: new Date().toISOString(),
    });
  }
}

function pauseFocusSession(userId) {
  const session = activeFocusSessions.get(userId);
  if (session) {
    const now = new Date().toISOString();
    const elapsed = Math.floor((Date.now() - new Date(session.lastTickAt).getTime()) / 1000);
    if (elapsed > 0) {
      session.accumulated = (session.accumulated || 0) + elapsed;
      session.lastTickAt = now;
    }
  }
}

async function endFocusSession(userId) {
  const session = activeFocusSessions.get(userId);
  if (!session) return;

  const now = new Date();
  const startTime = new Date(session.lastTickAt);
  const accumulated = session.accumulated || 0;
  const elapsed = Math.floor((now.getTime() - startTime.getTime()) / 1000);
  const totalSeconds = accumulated + elapsed;

  if (totalSeconds >= 10) {
    await stmts.insertFocusSession(
      session.userId,
      session.roomId,
      session.startedAt,
      now.toISOString(),
      totalSeconds
    );
  }

  activeFocusSessions.delete(userId);
}

async function endAllFocusSessions(roomId) {
  for (const [uid, session] of activeFocusSessions) {
    if (session.roomId === roomId) {
      await endFocusSession(uid);
    }
  }
}

async function setAllMembersStatus(roomId, status) {
  const members = await stmts.findRoomMembers(roomId);
  for (const m of members) {
    if (isInRoomOnline(m.user_id, roomId)) {
      await stmts.updateMemberStatus(status, roomId, m.user_id);
    }
  }
}

async function getMembersForRoom(roomId) {
  const members = await stmts.findRoomMembers(roomId);
  return members.map((m) => ({
    userId: m.user_id,
    nickname: m.nickname,
    status: m.status,
    isOnline: isInRoomOnline(m.user_id, roomId),
  }));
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

// 扫描发现某用户的连接已全部失效时调用（离线清扫的兜底）
async function handleUserOffline(io, userId) {
  const roomId = userRooms.get(userId);
  userSockets.delete(userId);

  if (roomId) {
    pauseFocusSession(userId);
    await stmts.updateMemberStatus('offline', roomId, userId);
    emitToRoom(io, roomId, 'member:status', {
      userId,
      status: 'offline',
      isOnline: false,
    });
    emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
  }
}

async function handleLeaveRoom(io, socket, userId, roomId) {
  const room = await stmts.findRoomById(roomId);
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
  await endFocusSession(userId);
  await stmts.updateMemberStatus('offline', roomId, userId);

  broadcastToRoom(io, roomId, 'member:left', { userId });
  broadcastToRoom(io, roomId, 'member:status', {
    userId,
    status: 'offline',
    isOnline: false,
  });
  broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
  emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));

  // 如果房间为空，清理定时器并删除房间
  const { count } = await stmts.countRoomMembers(roomId);
  if (count === 0) {
    const timer = roomTimers.get(roomId);
    if (timer) {
      if (timer.leaderboardInterval) clearInterval(timer.leaderboardInterval);
      if (timer.intervalId) clearInterval(timer.intervalId);
    }
    resetRoomTimer(roomId);
    await stmts.deleteRoom(roomId);
  }
}

function isRoomEmpty(roomId) {
  return ![...userRooms.values()].some((rid) => rid === roomId);
}

function ensureLeaderboardInterval(io, roomId, timer) {
  if (!timer.leaderboardInterval) {
    timer.leaderboardInterval = setInterval(async () => {
      emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
    }, 10000);
  }
}

// ==================== 计时模式 Tick 函数 ====================
function runPomodoroTick(io, roomId, timer) {
  timer.intervalId = setInterval(async () => {
    timer.remaining--;

    if (isRoomEmpty(roomId)) {
      clearInterval(timer.intervalId);
      if (timer.leaderboardInterval) clearInterval(timer.leaderboardInterval);
      resetRoomTimer(roomId);
      return;
    }

    if (timer.remaining <= 0) {
      clearInterval(timer.intervalId);

      if (timer.phase === 'focusing') {
        await endAllFocusSessions(roomId);
        timer.phase = 'resting';
        timer.totalDuration = timer.breakDuration || DEFAULT_BREAK;
        timer.remaining = timer.totalDuration;
        await setAllMembersStatus(roomId, 'resting');

        emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
        emitToRoom(io, roomId, 'timer:phaseChange', {
          phase: 'resting',
          message: '专注时间结束，进入休息期！可以发送消息聊天',
        });
        emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
        emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));

        runRestTick(io, roomId, timer);
      }
    } else {
      emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
    }
  }, 1000);
}

function runRestTick(io, roomId, timer) {
  timer.intervalId = setInterval(async () => {
    timer.remaining--;

    if (isRoomEmpty(roomId)) {
      clearInterval(timer.intervalId);
      if (timer.leaderboardInterval) clearInterval(timer.leaderboardInterval);
      resetRoomTimer(roomId);
      return;
    }

    if (timer.remaining <= 0) {
      clearInterval(timer.intervalId);
      timer.phase = 'idle';
      timer.totalDuration = timer.focusDuration || DEFAULT_FOCUS;
      timer.remaining = timer.totalDuration;
      emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
      emitToRoom(io, roomId, 'timer:phaseChange', {
        phase: 'idle',
        message: '休息时间结束，可以开始下一轮番茄钟',
      });
    } else {
      emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
    }
  }, 1000);
}

function runStopwatchTick(io, roomId, timer) {
  timer.intervalId = setInterval(async () => {
    timer.elapsed++;

    if (isRoomEmpty(roomId)) {
      clearInterval(timer.intervalId);
      if (timer.leaderboardInterval) clearInterval(timer.leaderboardInterval);
      await endAllFocusSessions(roomId);
      resetRoomTimer(roomId);
      return;
    }

    emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
  }, 1000);
}

function runCountdownTick(io, roomId, timer) {
  timer.intervalId = setInterval(async () => {
    timer.remaining--;

    if (isRoomEmpty(roomId)) {
      clearInterval(timer.intervalId);
      if (timer.leaderboardInterval) clearInterval(timer.leaderboardInterval);
      await endAllFocusSessions(roomId);
      resetRoomTimer(roomId);
      return;
    }

    if (timer.remaining <= 0) {
      clearInterval(timer.intervalId);
      await endAllFocusSessions(roomId);
      timer.phase = 'idle';
      await setAllMembersStatus(roomId, 'resting');

      emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
      emitToRoom(io, roomId, 'timer:phaseChange', {
        phase: 'idle',
        message: '倒计时结束！本次专注已完成',
      });
      emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
      emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
    } else {
      emitToRoom(io, roomId, 'timer:tick', buildTimerSnapshot(timer));
    }
  }, 1000);
}

// ==================== 主处理函数 ====================
function setupSocketHandlers(io) {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    const userId = socket.user.id;
    console.log(`[连接] 用户 ${socket.user.nickname} (ID:${userId}) 已连接`);

    addUserSocket(userId, socket.id);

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
      }

      const prevRoomId = userRooms.get(userId);
      if (prevRoomId && prevRoomId !== roomId) {
        socket.leave(`room:${prevRoomId}`);
        broadcastToRoom(io, prevRoomId, 'member:left', { userId });
      }

      socket.join(`room:${roomId}`);
      userRooms.set(userId, roomId);
      addUserSocket(userId, socket.id);

      const timer = getRoomTimerState(roomId);

      // 刷新页面/重进同一个房间：计时器处于专注期且自己原本也在专注（或仍有未结算的专注会话）时，
      // 保持「专注中」并复用原会话，不要把状态打回 resting、也不要丢掉已累计的专注时长。
      const wasFocusing = timer.phase === 'focusing' && (
        (existing && existing.status === 'focusing') ||
        (activeFocusSessions.has(userId) && activeFocusSessions.get(userId).roomId === roomId)
      );
      const restoreStatus = wasFocusing ? 'focusing' : 'resting';
      await stmts.updateMemberStatus(restoreStatus, roomId, userId);
      if (wasFocusing && !activeFocusSessions.has(userId)) {
        activeFocusSessions.set(userId, {
          userId,
          roomId,
          startedAt: new Date().toISOString(),
          lastTickAt: new Date().toISOString(),
          accumulated: 0,
        });
      }

      const members = await getMembersForRoom(roomId);
      const messages = (await stmts.findRecentMessages(roomId)).reverse();

      socket.emit('room:state', {
        room: toPublicRoom(room),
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
      broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
    });

    // ==================== 离开房间 ====================
    socket.on('room:leave', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;
      await handleLeaveRoom(io, socket, userId, roomId);
    });

    // ==================== 计时器：启动 ====================
    socket.on('timer:start', async (data = {}) => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getRoomTimerState(roomId);
      if (timer.phase === 'focusing' || timer.phase === 'resting') {
        return socket.emit('error', { message: '计时器已在进行中，请等待结束' });
      }

      const mode = data.mode || TIMER_MODE.POMODORO;
      if (!Object.values(TIMER_MODE).includes(mode)) {
        return socket.emit('error', { message: '无效的计时模式' });
      }

      timer.mode = mode;
      timer.phase = 'focusing';
      timer.startedBy = userId;
      timer.startedAt = new Date().toISOString();

      if (mode === TIMER_MODE.STOPWATCH) {
        timer.elapsed = 0;
      } else if (mode === TIMER_MODE.COUNTDOWN) {
        const duration = Math.min(Math.max(parseInt(data.duration) || DEFAULT_FOCUS, 60), 7200);
        timer.totalDuration = duration;
        timer.remaining = duration;
      } else {
        const focusMin = Math.min(Math.max(parseInt(data.focusDuration) || 25, 5), 60);
        const breakMin = Math.min(Math.max(parseInt(data.breakDuration) || 5, 1), 30);
        timer.focusDuration = focusMin * 60;
        timer.breakDuration = breakMin * 60;
        timer.totalDuration = timer.focusDuration;
        timer.remaining = timer.focusDuration;
      }

      const members = await stmts.findRoomMembers(roomId);
      for (const m of members) {
        if (isInRoomOnline(m.user_id, roomId)) {
          await stmts.updateMemberStatus('focusing', roomId, m.user_id);
          startFocusSession(m.user_id, roomId);
        }
      }

      ensureLeaderboardInterval(io, roomId, timer);

      if (mode === TIMER_MODE.STOPWATCH) {
        runStopwatchTick(io, roomId, timer);
      } else if (mode === TIMER_MODE.COUNTDOWN) {
        runCountdownTick(io, roomId, timer);
      } else {
        runPomodoroTick(io, roomId, timer);
      }

      const modeLabel = mode === TIMER_MODE.STOPWATCH ? '正计时' :
        mode === TIMER_MODE.COUNTDOWN ? '倒计时' : '番茄钟';

      emitToRoom(io, roomId, 'timer:started', {
        ...buildTimerSnapshot(timer),
        startedByNickname: socket.user.nickname,
        message: `${socket.user.nickname} 启动了${modeLabel}`,
      });
      emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
    });

    // ==================== 计时器：停止正计时 ====================
    socket.on('timer:stop', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getRoomTimerState(roomId);
      if (timer.mode !== TIMER_MODE.STOPWATCH) {
        return socket.emit('error', { message: '只有正计时模式可以手动停止' });
      }
      if (timer.phase !== 'focusing') {
        return socket.emit('error', { message: '计时器未在进行中' });
      }

      await endAllFocusSessions(roomId);
      await setAllMembersStatus(roomId, 'resting');
      resetRoomTimer(roomId);

      emitToRoom(io, roomId, 'timer:cancelled', {
        message: `${socket.user.nickname} 结束了计时`,
      });
      emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
      emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
    });

    // ==================== 计时器：取消（番茄钟/倒计时） ====================
    socket.on('timer:cancel', async () => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getRoomTimerState(roomId);
      if (timer.startedBy !== userId) {
        return socket.emit('error', { message: '只有启动者可以取消' });
      }
      if (timer.phase === 'idle') {
        return socket.emit('error', { message: '计时器未在进行中' });
      }

      await endAllFocusSessions(roomId);
      await setAllMembersStatus(roomId, 'resting');
      resetRoomTimer(roomId);

      emitToRoom(io, roomId, 'timer:cancelled', {
        message: `${socket.user.nickname} 取消了计时`,
      });
      emitToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
      emitToRoom(io, roomId, 'leaderboard:update', await getLeaderboardData(roomId));
    });

    // ==================== 聊天消息 ====================
    socket.on('chat:message', async (data) => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getRoomTimerState(roomId);
      if (timer.phase === 'focusing') {
        return socket.emit('error', { message: '专注期间禁止发送消息' });
      }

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

      emitToRoom(io, roomId, 'chat:message', message);
    });

    // ==================== 手动切换状态 ====================
    socket.on('status:change', async (data) => {
      const roomId = userRooms.get(userId);
      if (!roomId) return;

      const timer = getRoomTimerState(roomId);
      const { status } = data;

      if (timer.phase === 'focusing') {
        return socket.emit('error', { message: '计时器专注期间不可切换状态' });
      }
      if (!['focusing', 'resting'].includes(status)) {
        return socket.emit('error', { message: '无效的状态' });
      }

      if (status === 'focusing') {
        startFocusSession(userId, roomId);
      } else if (status === 'resting') {
        await endFocusSession(userId);
      }

      await stmts.updateMemberStatus(status, roomId, userId);
      broadcastToRoom(io, roomId, 'member:status', {
        userId,
        status,
        isOnline: true,
      });
      broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
    });

    // ==================== 断开连接 ====================
    socket.on('disconnect', async () => {
      console.log(`[断开] 用户 ${socket.user.nickname} (ID:${userId}) 连接 ${socket.id} 已断开`);

      // 同一账号可能还有其它标签页/设备在线：只有最后一个连接断开才算离线
      const wentOffline = removeUserSocket(userId, socket.id);
      if (!wentOffline) {
        // 同账号还有别的连接在线：只刷新一下在线成员列表（isOnline 仍为 true），不改状态
        const otherRoomId = userRooms.get(userId);
        if (otherRoomId) {
          broadcastToRoom(io, otherRoomId, 'members:update', await getMembersForRoom(otherRoomId));
        }
        return;
      }

      const roomId = userRooms.get(userId);
      pauseFocusSession(userId);

      if (roomId) {
        await stmts.updateMemberStatus('offline', roomId, userId);
        broadcastToRoom(io, roomId, 'member:status', {
          userId,
          status: 'offline',
          isOnline: false,
        });
        broadcastToRoom(io, roomId, 'members:update', await getMembersForRoom(roomId));
      }
    });

    // ==================== 重连恢复 ====================
    socket.on('room:reconnect', async (data) => {
      const { roomId } = data;
      if (roomId == null) return;

      const room = await stmts.findRoomById(roomId);
      if (!room) return;

      const member = await stmts.findRoomMember(roomId, userId);
      if (!member) return;

      addUserSocket(userId, socket.id);
      socket.join(`room:${roomId}`);
      userRooms.set(userId, roomId);

      const timer = getRoomTimerState(roomId);

      // 断线时若是专注期且还有未结算的专注会话，重连后恢复为「专注中」；否则保留原状态（offline → resting）
      let restoreStatus = member.status === 'offline' ? 'resting' : member.status;
      const wasFocusing = timer.phase === 'focusing' &&
        activeFocusSessions.has(userId) &&
        activeFocusSessions.get(userId).roomId === roomId;
      if (wasFocusing) restoreStatus = 'focusing';
      await stmts.updateMemberStatus(restoreStatus, roomId, userId);

      const members = await getMembersForRoom(roomId);

      socket.emit('room:state', {
        room: toPublicRoom(room),
        members,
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

      if (timer.phase === 'focusing') {
        if (!activeFocusSessions.has(userId)) {
          activeFocusSessions.set(userId, {
            userId,
            roomId,
            startedAt: new Date().toISOString(),
            lastTickAt: new Date().toISOString(),
            accumulated: 0,
          });
        }
      }
    });

    // 连接建立时不再自动注册任何超时器
  });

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

module.exports = { setupSocketHandlers };

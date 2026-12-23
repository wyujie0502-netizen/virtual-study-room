const express = require('express');
const { stmts } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { getUserPresenceSnapshot } = require('../socket/handlers');

const router = express.Router();
router.use(authMiddleware);

function normalizeMessage(value, maxLen = 100) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function publicUser(row) {
  if (!row) return null;
  return { id: row.id, nickname: row.nickname, friend_code: row.friend_code };
}

async function resolveTargetUser(body) {
  const userId = Number(body?.userId);
  if (Number.isInteger(userId) && userId > 0) {
    return stmts.findUserById(userId);
  }
  const code = typeof body?.friendCode === 'string' ? body.friendCode.trim() : '';
  if (code) return stmts.findUserByFriendCode(code);
  return null;
}

async function relationBetween(meId, otherId) {
  if (await stmts.isBlockedBy(meId, otherId)) return 'blocked_by_me';
  if (await stmts.isBlockedBy(otherId, meId)) return 'blocked';
  const f = await stmts.findFriendshipBetween(meId, otherId);
  if (!f || f.status === 'rejected') return 'none';
  if (f.status === 'accepted') return 'friend';
  return f.requester_id === meId ? 'pending_out' : 'pending_in';
}

// GET /api/friends — 好友页总览：好友(含在线/所在房间)、收到的申请、发出的申请、黑名单、我的好友码
router.get('/', async (req, res) => {
  const me = Number(req.user.id);
  const meRow = await stmts.findUserById(me);

  const friendRows = await stmts.findAcceptedFriends(me);
  const friends = [];
  for (const row of friendRows) {
    const presence = await getUserPresenceSnapshot(row.friend_id);
    const latest = await stmts.findLatestPrivateMessage(me, row.friend_id);
    const unreadCount = await stmts.countUnreadFromFriend(me, row.friend_id);
    friends.push({
      userId: row.friend_id,
      nickname: row.nickname,
      friend_code: row.friend_code,
      friendsSince: row.friends_since,
      online: presence.online,
      status: presence.status, // online | focusing | resting | offline
      room: presence.room,     // { id, name, room_code, is_private, has_password } | null
      unreadCount,
      lastMessage: latest ? {
        id: latest.id,
        content: latest.content,
        senderId: latest.sender_id,
        fromMe: latest.sender_id === me,
        createdAt: latest.created_at,
      } : null,
    });
  }

  const incoming = await stmts.findPendingIncomingRequests(me);
  const outgoing = await stmts.findPendingOutgoingRequests(me);
  const blocked = await stmts.findBlockedUsers(me);
  const sentInvites = await stmts.findSentPendingInvitesForUser(me);
  const myPresence = await getUserPresenceSnapshot(me);

  res.json({
    myCode: meRow?.friend_code || '',
    myRoom: myPresence.room,
    friends,
    incomingRequests: incoming.map((r) => ({
      id: r.id,
      from: { id: r.requester_id, nickname: r.requester_nickname, friend_code: r.requester_friend_code },
      message: r.message || '',
      createdAt: r.updated_at || r.created_at,
    })),
    outgoingRequests: outgoing.map((r) => ({
      id: r.id,
      to: { id: r.addressee_id, nickname: r.addressee_nickname, friend_code: r.addressee_friend_code },
      message: r.message || '',
      createdAt: r.updated_at || r.created_at,
    })),
    blocked: blocked.map((b) => ({
      userId: b.user_id,
      nickname: b.nickname,
      friend_code: b.friend_code,
      createdAt: b.created_at,
    })),
    sentInvites: sentInvites.map((i) => ({
      id: i.id,
      roomId: i.room_id,
      roomName: i.room_name,
      roomCode: i.room_code,
      inviteeId: i.invitee_id,
      inviteeNickname: i.invitee_nickname,
      createdAt: i.created_at,
      expiresAt: i.expires_at,
    })),
  });
});

// GET /api/friends/summary — 底部导航红点使用的轻量计数
router.get('/summary', async (req, res) => {
  const me = Number(req.user.id);
  const incoming = await stmts.findPendingIncomingRequests(me);
  const unreadMessages = await stmts.countAllUnreadPrivate(me);
  const pendingInvites = await stmts.countPendingRoomInvites(me);
  res.json({
    pendingRequests: incoming.length,
    unreadMessages,
    pendingInvites,
    total: incoming.length + pendingInvites,
  });
});

// GET /api/friends/search?q= — 按好友码（去易混字符，6 位）或完整昵称精确搜索
router.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) return res.status(400).json({ error: '请输入好友码或完整昵称' });

  let found = null;
  if (/^[A-Za-z0-9]{6}$/.test(q)) {
    found = await stmts.findUserByFriendCode(q.toUpperCase());
  }
  if (!found) {
    found = await stmts.findUserByNickname(q);
  }
  if (!found) {
    return res.json({ user: null, relation: null });
  }
  if (found.id === req.user.id) {
    return res.json({ user: null, relation: 'self', isSelf: true });
  }
  const relation = await relationBetween(req.user.id, found.id);
  res.json({ user: publicUser(found), relation });
});

// POST /api/friends/requests — 发送好友申请（支持备注；对方也向你发过申请时自动成为好友）
router.post('/requests', async (req, res) => {
  const me = Number(req.user.id);
  const target = await resolveTargetUser(req.body);
  if (!target) return res.status(404).json({ error: '未找到该用户，请核对好友码或完整昵称' });
  if (target.id === me) return res.status(400).json({ error: '不能添加自己为好友' });

  if (await stmts.isBlockedEitherWay(me, target.id)) {
    return res.status(403).json({ error: '无法向该用户发送好友申请' });
  }

  const message = normalizeMessage(req.body?.message, 100);
  const existing = await stmts.findFriendshipBetween(me, target.id);
  const io = req.app.get('io');

  if (existing) {
    if (existing.status === 'accepted') {
      return res.status(409).json({ error: '你们已经是好友了' });
    }
    if (existing.status === 'pending') {
      if (existing.requester_id === me) {
        return res.status(409).json({ error: '已发送过好友申请，请等待对方处理' });
      }
      // 对方已经向你发过申请 → 直接互相通过
      await stmts.updateFriendshipStatus(existing.id, 'accepted');
      if (io) {
        io.to(`user:${target.id}`).emit('friend:accepted', { friend: publicUser(await stmts.findUserById(me)), auto: true });
        io.to(`user:${target.id}`).emit('social:refresh', { reason: 'friend' });
        io.to(`user:${me}`).emit('social:refresh', { reason: 'friend' });
      }
      return res.json({ autoAccepted: true, friendshipId: existing.id, friend: publicUser(target) });
    }
    // 重新申请（之前被拒绝或已撤回）
    await stmts.updateFriendRequest(existing.id, me, target.id, message);
    if (io) {
      io.to(`user:${target.id}`).emit('friend:request', {
        id: existing.id,
        from: publicUser(await stmts.findUserById(me)),
        message,
      });
      io.to(`user:${target.id}`).emit('social:refresh', { reason: 'request' });
    }
    return res.status(201).json({ request: { id: existing.id, to: publicUser(target), message } });
  }

  const result = await stmts.insertFriendRequest(me, target.id, message);
  const requestId = result.lastInsertRowid;
  if (io) {
    io.to(`user:${target.id}`).emit('friend:request', {
      id: requestId,
      from: publicUser(await stmts.findUserById(me)),
      message,
    });
    io.to(`user:${target.id}`).emit('social:refresh', { reason: 'request' });
  }
  res.status(201).json({ request: { id: requestId, to: publicUser(target), message } });
});

// POST /api/friends/requests/:id/accept — 同意好友申请
router.post('/requests/:id/accept', async (req, res) => {
  const me = Number(req.user.id);
  const row = await stmts.findFriendshipById(req.params.id);
  if (!row) return res.status(404).json({ error: '申请不存在' });
  if (row.addressee_id !== me) return res.status(403).json({ error: '无权处理该申请' });
  if (row.status !== 'pending') return res.status(400).json({ error: '该申请已处理过' });
  if (await stmts.isBlockedEitherWay(me, row.requester_id)) {
    return res.status(403).json({ error: '无法通过该申请' });
  }

  await stmts.updateFriendshipStatus(row.id, 'accepted');
  const requester = await stmts.findUserById(row.requester_id);
  const meRow = await stmts.findUserById(me);
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${row.requester_id}`).emit('friend:accepted', { friend: publicUser(meRow) });
    io.to(`user:${row.requester_id}`).emit('social:refresh', { reason: 'friend' });
    io.to(`user:${me}`).emit('social:refresh', { reason: 'friend' });
  }
  res.json({ success: true, friend: publicUser(requester) });
});

// POST /api/friends/requests/:id/reject — 拒绝好友申请
router.post('/requests/:id/reject', async (req, res) => {
  const me = Number(req.user.id);
  const row = await stmts.findFriendshipById(req.params.id);
  if (!row) return res.status(404).json({ error: '申请不存在' });
  if (row.addressee_id !== me) return res.status(403).json({ error: '无权处理该申请' });
  if (row.status !== 'pending') return res.status(400).json({ error: '该申请已处理过' });
  await stmts.updateFriendshipStatus(row.id, 'rejected');
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${row.requester_id}`).emit('social:refresh', { reason: 'request' });
    io.to(`user:${me}`).emit('social:refresh', { reason: 'request' });
  }
  res.json({ success: true });
});

// DELETE /api/friends/requests/:id — 撤回自己发出的好友申请
router.delete('/requests/:id', async (req, res) => {
  const me = Number(req.user.id);
  const row = await stmts.findFriendshipById(req.params.id);
  if (!row) return res.status(404).json({ error: '申请不存在' });
  if (row.requester_id !== me) return res.status(403).json({ error: '只能撤回自己发出的申请' });
  if (row.status !== 'pending') return res.status(400).json({ error: '该申请已处理过，无法撤回' });
  await stmts.deleteFriendship(row.id);
  const io = req.app.get('io');
  if (io) io.to(`user:${row.addressee_id}`).emit('social:refresh', { reason: 'request' });
  res.json({ success: true });
});

// POST /api/friends/block/:userId — 拉黑（同时解除好友关系）
router.post('/block/:userId', async (req, res) => {
  const me = Number(req.user.id);
  const targetId = Number(req.params.userId);
  if (!Number.isInteger(targetId) || targetId <= 0) return res.status(400).json({ error: '无效的用户 ID' });
  if (targetId === me) return res.status(400).json({ error: '不能拉黑自己' });
  const target = await stmts.findUserById(targetId);
  if (!target) return res.status(404).json({ error: '用户不存在' });

  await stmts.insertBlock(me, targetId);
  await stmts.deleteFriendshipBetween(me, targetId);

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${targetId}`).emit('social:refresh', { reason: 'friend' });
    io.to(`user:${me}`).emit('social:refresh', { reason: 'friend' });
  }
  res.json({ success: true });
});

// DELETE /api/friends/block/:userId — 解除拉黑
router.delete('/block/:userId', async (req, res) => {
  const me = Number(req.user.id);
  const targetId = Number(req.params.userId);
  await stmts.deleteBlock(me, targetId);
  res.json({ success: true });
});

// DELETE /api/friends/:friendId — 删除好友（双向解除）
router.delete('/:friendId', async (req, res) => {
  const me = Number(req.user.id);
  const friendId = Number(req.params.friendId);
  const row = await stmts.findFriendshipBetween(me, friendId);
  if (!row || row.status !== 'accepted') {
    return res.status(404).json({ error: '你们不是好友' });
  }
  await stmts.deleteFriendship(row.id);
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${friendId}`).emit('social:refresh', { reason: 'friend' });
    io.to(`user:${me}`).emit('social:refresh', { reason: 'friend' });
  }
  res.json({ success: true });
});

// ==================== 1v1 私聊 ====================
async function ensureCanChat(me, friendId) {
  const friendship = await stmts.findFriendshipBetween(me, friendId);
  if (!friendship || friendship.status !== 'accepted') return { ok: false, status: 403, error: '只能和好友私聊' };
  if (await stmts.isBlockedEitherWay(me, friendId)) return { ok: false, status: 403, error: '无法向该用户发送消息' };
  return { ok: true };
}

function mapPrivateMessage(row, me) {
  return {
    id: row.id,
    senderId: row.sender_id,
    receiverId: row.receiver_id,
    senderNickname: row.sender_nickname,
    content: row.content,
    createdAt: row.created_at,
    readAt: row.read_at || null,
    fromMe: row.sender_id === me,
  };
}

// GET /api/friends/chats/:friendId/messages — 拉取与某好友的最近私聊记录，并标记已读
router.get('/chats/:friendId/messages', async (req, res) => {
  const me = Number(req.user.id);
  const friendId = Number(req.params.friendId);
  const check = await ensureCanChat(me, friendId);
  if (!check.ok) return res.status(check.status).json({ error: check.error });

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);
  const rows = await stmts.findConversationMessages(me, friendId, limit);
  await stmts.markConversationRead(me, friendId);
  res.json({ messages: rows.map((r) => mapPrivateMessage(r, me)) });
});

// POST /api/friends/chats/:friendId/messages — 发送私聊消息（HTTP + Socket.IO 实时推给接收方）
router.post('/chats/:friendId/messages', async (req, res) => {
  const me = Number(req.user.id);
  const friendId = Number(req.params.friendId);
  const check = await ensureCanChat(me, friendId);
  if (!check.ok) return res.status(check.status).json({ error: check.error });

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content) return res.status(400).json({ error: '消息内容不能为空' });
  if (content.length > 500) return res.status(400).json({ error: '消息内容过长（最多 500 字）' });

  const result = await stmts.insertPrivateMessage(me, friendId, content);
  const row = await stmts.findPrivateMessageById(result.lastInsertRowid);
  const message = mapPrivateMessage(row, me);

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${friendId}`).emit('private:message', { ...message, fromMe: false });
  }

  res.status(201).json({ message });
});

// POST /api/friends/chats/:friendId/read — 将对方发来的消息标记已读
router.post('/chats/:friendId/read', async (req, res) => {
  const me = Number(req.user.id);
  const friendId = Number(req.params.friendId);
  const check = await ensureCanChat(me, friendId);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  await stmts.markConversationRead(me, friendId);
  res.json({ success: true });
});

module.exports = router;
const express = require('express');
const bcrypt = require('bcryptjs');
const { stmts, toPublicRoom } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { randomCode, randomInviteToken } = require('../utils/codes');
const { toInviteView } = require('../utils/inviteView');

const router = express.Router();

// 所有房间接口都需要登录
router.use(authMiddleware);

const MAX_ROOM_MEMBERS = 8;

// 通知所有在线客户端「大厅房间列表有变化」
function notifyRoomsChanged(req) {
  const io = req.app.get('io');
  if (io) io.emit('rooms:changed', {});
}

function notifySocialRefresh(req) {
  const io = req.app.get('io');
  if (io) io.emit('social:refresh', { reason: 'presence' });
}

// 房主视角附加专属邀请令牌（仅房主可见）
function roomViewFor(room, userId) {
  const pub = toPublicRoom(room);
  if (room && room.creator_id === userId && room.invite_token) {
    pub.invite_token = room.invite_token;
  }
  return pub;
}

async function uniqueRoomCode() {
  for (let i = 0; i < 30; i++) {
    const code = randomCode(6);
    const exists = await stmts.findRoomByCode(code);
    if (!exists) return code;
  }
  throw new Error('生成房间码失败');
}

async function uniqueInviteToken() {
  for (let i = 0; i < 10; i++) {
    const token = randomInviteToken();
    const exists = await stmts.findRoomByInviteToken(token);
    if (!exists) return token;
  }
  throw new Error('生成邀请链接失败');
}

// ==================== 邀请链接（房主专属，免密进入） ====================
// 注意：这些路由必须放在 /:id 之前，避免被当成房间 id

// GET /api/rooms/invite/:token — 校验房主邀请链接并返回房间信息
router.get('/invite/:token', async (req, res) => {
  const room = await stmts.findRoomByInviteToken(req.params.token);
  if (!room) {
    return res.status(404).json({ error: '邀请链接无效或已被重置' });
  }
  res.json({ room: toPublicRoom(room), isOwnerInvite: true });
});

// POST /api/rooms/invite/:token/join — 通过房主邀请链接免密加入
router.post('/invite/:token/join', async (req, res) => {
  const room = await stmts.findRoomByInviteToken(req.params.token);
  if (!room) {
    return res.status(404).json({ error: '邀请链接无效或已被重置' });
  }

  const existing = await stmts.findRoomMember(room.id, req.user.id);
  if (existing) {
    return res.json({ room: toPublicRoom(room), alreadyJoined: true });
  }

  const inserted = await stmts.insertRoomMemberIfSpace(room.id, req.user.id, 'resting', MAX_ROOM_MEMBERS);
  if (!inserted.changes) {
    return res.status(400).json({ error: '房间已满（上限 8 人）' });
  }

  notifyRoomsChanged(req);
  notifySocialRefresh(req);
  res.json({ room: toPublicRoom(room), joined: true });
});

// GET /api/rooms/code/:code — 通过 6 位房间码查找房间（大厅快速加入）
router.get('/code/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (code.length !== 6) {
    return res.status(400).json({ error: '房间码为 6 位字母数字' });
  }
  const room = await stmts.findRoomByCode(code);
  if (!room) {
    return res.status(404).json({ error: '房间码无效或房间已关闭' });
  }
  const existing = await stmts.findRoomMember(room.id, req.user.id);
  res.json({ room: toPublicRoom(room), alreadyMember: Boolean(existing) });
});

// ==================== 房间列表 ====================
// GET /api/rooms — 获取房间列表
//   公开房间 + 有密码的私密房间（所有人可见）+ 自己创建的无密码私密房间
router.get('/', async (req, res) => {
  const publicRooms = await stmts.findPublicRooms();
  const privateRooms = await stmts.findRoomByCreator(req.user.id);

  // 合并去重
  const roomMap = new Map();
  for (const r of publicRooms) roomMap.set(r.id, r);
  for (const r of privateRooms) roomMap.set(r.id, r);

  res.json({ rooms: Array.from(roomMap.values()).map(toPublicRoom) });
});

// POST /api/rooms — 创建房间
router.post('/', async (req, res) => {
  const { name, password } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return res.status(400).json({ error: '房间名称不能为空' });
  }
  if (name.trim().length > 30) {
    return res.status(400).json({ error: '房间名称不能超过 30 个字符' });
  }

  // v5 只保留两种房间：公开房（无密码）与密码房（必须设置密码）。
  // 密码房在数据库里仍沿用 is_private = 1 标记（保持与历史数据兼容），对外统一用 has_password 区分。
  const rawPassword = password === undefined || password === null ? '' : String(password).trim();
  let password_hash = null;
  if (rawPassword.length > 0) {
    if (rawPassword.length < 3) {
      return res.status(400).json({ error: '房间密码至少 3 位' });
    }
    password_hash = bcrypt.hashSync(rawPassword, 10);
  } else if (req.body.is_private) {
    return res.status(400).json({ error: '密码房必须设置至少 3 位密码' });
  }

  const result = await stmts.insertRoom(name.trim(), password_hash ? 1 : 0, req.user.id, password_hash);
  if (!result.lastInsertRowid) {
    return res.status(500).json({ error: '创建房间失败，请重试' });
  }
  const room = await stmts.findRoomById(result.lastInsertRowid);
  if (!room) {
    return res.status(500).json({ error: '创建房间失败，请重试' });
  }

  // 创建者自动加入房间
  await stmts.insertRoomMember(room.id, req.user.id, 'resting');

  notifyRoomsChanged(req);
  res.status(201).json({ room: roomViewFor(room, req.user.id) });
});

// GET /api/rooms/:id — 获取房间详情
router.get('/:id', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) {
    return res.status(404).json({ error: '房间不存在' });
  }

  // 无密码的私密房间仅创建者 / 管理员可以查看
  const isAdmin = req.user.is_admin === 1;
  if (room.is_private && !room.password_hash && room.creator_id !== req.user.id && !isAdmin) {
    return res.status(403).json({ error: '无权访问该房间' });
  }

  const members = await stmts.findRoomMembers(room.id);
  const messages = (await stmts.findRecentMessages(room.id)).reverse();
  const leaderboard = await stmts.getRoomFocusLeaderboard(room.id);

  res.json({ room: roomViewFor(room, req.user.id), members, messages, leaderboard });
});

// POST /api/rooms/:id/join — 加入房间
router.post('/:id/join', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) {
    return res.status(404).json({ error: '房间不存在' });
  }

  const isAdmin = req.user.is_admin === 1;

  // 无密码的私密房间仅创建者可以加入
  if (room.is_private && !room.password_hash && room.creator_id !== req.user.id && !isAdmin) {
    return res.status(403).json({ error: '私密房间无法加入' });
  }

  // 先检查是否已在房间（老成员在 8 人满房时重进也应返回 alreadyJoined，而不是「已满」，也无需再次输入密码）
  const existing = await stmts.findRoomMember(room.id, req.user.id);
  if (existing) {
    return res.json({ room: toPublicRoom(room), alreadyJoined: true });
  }

  // 有密码的私密房间：需要验证密码（管理员可跳过）
  if (room.is_private && room.password_hash && !isAdmin) {
    const { password } = req.body;
    if (!password || !bcrypt.compareSync(String(password), room.password_hash)) {
      return res.status(403).json({ error: '房间密码错误' });
    }
  }

  // 上限 8 人：用单条 SQL「计数 + 插入」保证并发下也不会超员
  const inserted = await stmts.insertRoomMemberIfSpace(room.id, req.user.id, 'resting', MAX_ROOM_MEMBERS);
  if (!inserted.changes) {
    return res.status(400).json({ error: '房间已满（上限 8 人）' });
  }

  notifyRoomsChanged(req);
  notifySocialRefresh(req);
  res.json({ room: toPublicRoom(room), joined: true });
});

// POST /api/rooms/:id/room-code/reset — 重置房间码（仅房主）
router.post('/:id/room-code/reset', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) return res.status(404).json({ error: '房间不存在' });
  if (room.creator_id !== req.user.id) {
    return res.status(403).json({ error: '只有房主可以重置房间码' });
  }
  const code = await uniqueRoomCode();
  await stmts.updateRoomCode(room.id, code);
  notifyRoomsChanged(req);
  res.json({ roomId: room.id, room_code: code });
});

// POST /api/rooms/:id/invite-link/reset — 重置房主免密邀请链接（仅房主，旧链接立即失效）
router.post('/:id/invite-link/reset', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) return res.status(404).json({ error: '房间不存在' });
  if (room.creator_id !== req.user.id) {
    return res.status(403).json({ error: '只有房主可以重置邀请链接' });
  }
  const token = await uniqueInviteToken();
  await stmts.updateRoomInviteToken(room.id, token);
  res.json({ roomId: room.id, invite_token: token });
});

// POST /api/rooms/:id/invites — 向好友发送定向邀请（所有房间成员都可以发）
router.post('/:id/invites', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) return res.status(404).json({ error: '房间不存在' });

  const member = await stmts.findRoomMember(room.id, req.user.id);
  if (!member) return res.status(403).json({ error: '只有房间成员可以邀请好友' });

  const inviteeId = Number(req.body?.inviteeId);
  if (!Number.isInteger(inviteeId) || inviteeId <= 0) {
    return res.status(400).json({ error: '无效的好友 ID' });
  }
  if (inviteeId === req.user.id) {
    return res.status(400).json({ error: '不能邀请自己' });
  }

  const invitee = await stmts.findUserById(inviteeId);
  if (!invitee) return res.status(404).json({ error: '用户不存在' });

  const friendship = await stmts.findFriendshipBetween(req.user.id, inviteeId);
  if (!friendship || friendship.status !== 'accepted') {
    return res.status(403).json({ error: '只能邀请好友进入房间' });
  }
  if (await stmts.isBlockedEitherWay(req.user.id, inviteeId)) {
    return res.status(403).json({ error: '无法向该用户发送邀请' });
  }
  if (await stmts.findRoomMember(room.id, inviteeId)) {
    return res.status(400).json({ error: '对方已经在房间里了' });
  }

  const existingInvite = await stmts.findPendingInviteForRoomInvitee(room.id, inviteeId);
  if (existingInvite) {
    return res.status(409).json({ error: '已经向该好友发送过邀请，等待对方处理' });
  }

  let message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (message.length > 100) message = message.slice(0, 100);

  const result = await stmts.insertRoomInvite(room.id, req.user.id, inviteeId, message);
  const row = await stmts.findRoomInviteById(result.lastInsertRowid);
  const view = toInviteView(row);

  // 实时通知被邀请人
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${inviteeId}`).emit('room:invite', view);
    io.to(`user:${inviteeId}`).emit('social:refresh', { reason: 'invite' });
  }

  res.status(201).json({ invite: view });
});

// POST /api/rooms/:id/leave — 离开房间
router.post('/:id/leave', async (req, res) => {
  const member = await stmts.findRoomMember(req.params.id, req.user.id);
  if (!member) {
    return res.status(400).json({ error: '你不在该房间中' });
  }

  const roomId = parseInt(req.params.id);
  const userId = req.user.id;

  // 如果是房主离开，转让给最早加入的第二位成员
  const room = await stmts.findRoomById(roomId);
  if (room && room.creator_id === userId) {
    const nextMember = await stmts.findEarliestMemberExcept(roomId, userId);
    if (nextMember) {
      await stmts.updateRoomCreator(roomId, nextMember.user_id);
    }
  }

  await stmts.deleteRoomMember(roomId, userId);

  // 如果房间为空，删除房间
  const { count } = await stmts.countRoomMembers(roomId);
  if (count === 0) {
    await stmts.archiveRoom(roomId);
  }

  notifyRoomsChanged(req);
  notifySocialRefresh(req);
  res.json({ success: true });
});

// DELETE /api/rooms/:id — 删除房间（创建者或管理员可删除）
router.delete('/:id', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) {
    return res.status(404).json({ error: '房间不存在' });
  }

  const isAdmin = req.user.is_admin === 1;
  if (room.creator_id !== req.user.id && !isAdmin) {
    return res.status(403).json({ error: '只有房间创建者或管理员可以删除房间' });
  }

  await stmts.archiveRoom(req.params.id);
  notifyRoomsChanged(req);
  notifySocialRefresh(req);
  res.json({ success: true });
});

module.exports = router;
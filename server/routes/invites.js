const express = require('express');
const bcrypt = require('bcryptjs');
const { stmts, toPublicRoom } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { toInviteView } = require('../utils/inviteView');

const router = express.Router();
router.use(authMiddleware);

const MAX_ROOM_MEMBERS = 8;

// GET /api/invites — 我收到的定向邀请（含历史状态，pending 优先）
router.get('/', async (req, res) => {
  const rows = await stmts.findRoomInvitesForUser(req.user.id);
  res.json({ invites: rows.map(toInviteView) });
});

// POST /api/invites/:id/accept — 接受邀请并进入房间
//   公开房：免密；密码房：仅当邀请人是房主时免密，否则需要输入房间密码
router.post('/:id/accept', async (req, res) => {
  const invite = await stmts.findRoomInviteById(req.params.id);
  if (!invite) return res.status(404).json({ error: '邀请不存在' });

  if (invite.invitee_id !== req.user.id) {
    return res.status(403).json({ error: '无权处理该邀请' });
  }

  const effectiveStatus = invite.effective_status || invite.status;
  if (effectiveStatus === 'expired') {
    return res.status(400).json({ error: '邀请已过期（有效期 7 天）' });
  }
  if (invite.status !== 'pending') {
    return res.status(400).json({ error: '该邀请已处理过' });
  }
  if (invite.room_archived_at) {
    return res.status(400).json({ error: '房间已关闭' });
  }

  const room = await stmts.findRoomById(invite.room_id);
  if (!room) return res.status(404).json({ error: '房间不存在或已关闭' });

  // 被邀请人已被拉黑？邀请人/被邀请人任一拉黑都拒绝（现状拉黑时不会留 pending，但兜底）
  if (await stmts.isBlockedEitherWay(req.user.id, invite.inviter_id)) {
    return res.status(403).json({ error: '无法接受该邀请' });
  }

  const existing = await stmts.findRoomMember(room.id, req.user.id);
  if (existing) {
    await stmts.updateRoomInviteStatus(invite.id, 'accepted');
    return res.json({ room: toPublicRoom(room), alreadyJoined: true });
  }

  const isAdmin = req.user.is_admin === 1;
  const inviterIsOwner = Number(room.creator_id) === Number(invite.inviter_id);
  const requiresPassword = Boolean(room.password_hash) && !inviterIsOwner && !isAdmin;

  if (requiresPassword) {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !bcrypt.compareSync(password, room.password_hash)) {
      return res.status(403).json({ error: '该邀请不是房主发出，需要输入正确的房间密码' });
    }
  }

  const inserted = await stmts.insertRoomMemberIfSpace(room.id, req.user.id, 'resting', MAX_ROOM_MEMBERS);
  if (!inserted.changes) {
    return res.status(400).json({ error: '房间已满（上限 8 人）' });
  }

  await stmts.updateRoomInviteStatus(invite.id, 'accepted');

  const io = req.app.get('io');
  if (io) {
    io.emit('rooms:changed', { roomId: room.id });
    io.emit('social:refresh', { reason: 'presence' });
  }

  res.json({ room: toPublicRoom(room), joined: true });
});

// POST /api/invites/:id/decline — 拒绝邀请
router.post('/:id/decline', async (req, res) => {
  const invite = await stmts.findRoomInviteById(req.params.id);
  if (!invite) return res.status(404).json({ error: '邀请不存在' });
  if (invite.invitee_id !== req.user.id) {
    return res.status(403).json({ error: '无权处理该邀请' });
  }
  const effectiveStatus = invite.effective_status || invite.status;
  if (effectiveStatus !== 'pending') {
    return res.status(400).json({ error: '该邀请已失效或已处理' });
  }
  await stmts.updateRoomInviteStatus(invite.id, 'declined');
  res.json({ success: true });
});

module.exports = router;
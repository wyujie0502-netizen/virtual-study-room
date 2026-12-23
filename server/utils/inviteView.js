// 把 room_invites 联表查询结果转成前端可用的统一结构
// requiresPassword 动态计算：密码房只有房主发出的邀请免密；公开房永远免密
function toInviteView(row) {
  if (!row) return row;
  const hasPassword = Boolean(row.room_has_password);
  const inviterIsOwner = Number(row.room_creator_id) === Number(row.inviter_id);
  const status = row.effective_status || row.status;
  return {
    id: row.id,
    roomId: row.room_id,
    roomName: row.room_name,
    roomCode: row.room_code,
    roomIsPrivate: Boolean(row.is_private ?? row.room_is_private),
    roomHasPassword: hasPassword,
    inviterId: row.inviter_id,
    inviterNickname: row.inviter_nickname,
    inviteeId: row.invitee_id,
    inviteeNickname: row.invitee_nickname,
    message: row.message || '',
    status,
    requiresPassword: hasPassword && !inviterIsOwner,
    memberCount: Number(row.room_member_count ?? 0),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    respondedAt: row.responded_at || null,
  };
}

module.exports = { toInviteView };
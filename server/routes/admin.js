const express = require('express');
const { stmts, toPublicRoom } = require('../db');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');
const { createBackup, listBackups, resolveBackupPath } = require('../backup');

const router = express.Router();

// 所有管理接口需要登录 + 管理员权限
router.use(authMiddleware);
router.use(adminMiddleware);

// GET /api/admin/rooms — 列出所有房间（含私密、含成员详情）
router.get('/rooms', async (req, res) => {
  const rooms = await stmts.findAllRooms();
  res.json({ rooms: rooms.map(toPublicRoom) });
});

// DELETE /api/admin/rooms/:id — 强制关闭任意房间
router.delete('/rooms/:id', async (req, res) => {
  const room = await stmts.findRoomById(req.params.id);
  if (!room) {
    return res.status(404).json({ error: '房间不存在' });
  }
  await stmts.archiveRoom(req.params.id);
  const io = req.app.get('io');
  if (io) io.emit('rooms:changed', {});
  res.json({ success: true, message: `房间「${room.name}」已被管理员关闭` });
});

// GET /api/admin/users — 列出所有用户
router.get('/users', async (req, res) => {
  const users = await stmts.findAllUsers();
  res.json({ users });
});

// ==================== 数据备份 ====================
// POST /api/admin/backup — 立即创建一份 SQLite 在线备份（VACUUM INTO）
router.post('/backup', async (req, res) => {
  try {
    const backup = await createBackup();
    res.status(201).json({ backup });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || '备份失败' });
  }
});

// GET /api/admin/backups — 列出最近备份
router.get('/backups', async (req, res) => {
  res.json({ backups: listBackups(), keep: 7 });
});

// GET /api/admin/backups/:filename — 下载指定备份文件
router.get('/backups/:filename', async (req, res) => {
  const fullPath = resolveBackupPath(req.params.filename);
  if (!fullPath) {
    return res.status(404).json({ error: '备份文件不存在' });
  }
  res.download(fullPath, req.params.filename, (err) => {
    if (err && !res.headersSent) {
      res.status(500).json({ error: '下载备份失败' });
    }
  });
});

module.exports = router;

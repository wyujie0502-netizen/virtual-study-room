const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { stmts } = require('../db');
const { generateToken, authMiddleware } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// 注册邀请码：设置环境变量 REGISTER_CODE 后，注册必须携带正确邀请码
const REGISTER_CODE = (process.env.REGISTER_CODE || '').trim();

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// 登录 / 注册限流（按 IP，单进程内存计数）
const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: '登录尝试过于频繁，请 15 分钟后再试',
});
const registerLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: '注册请求过于频繁，请稍后再试',
});

// GET /api/auth/config — 公开的注册配置（前端据此决定是否展示邀请码输入框）
router.get('/config', (req, res) => {
  res.json({
    registerRequiresCode: Boolean(REGISTER_CODE),
    minPasswordLength: 6,
  });
});

// POST /api/auth/register — 用户注册
router.post('/register', registerLimiter, async (req, res) => {
  const nickname = typeof req.body?.nickname === 'string' ? req.body.nickname.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';

  if (!nickname || !password) {
    return res.status(400).json({ error: '昵称和密码不能为空' });
  }
  if (nickname.length < 2 || nickname.length > 20) {
    return res.status(400).json({ error: '昵称长度需在 2-20 个字符之间' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: '密码长度至少 6 位' });
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: '密码过长（最多 72 字节）' });
  }
  if (REGISTER_CODE && (!inviteCode || !safeEqual(inviteCode, REGISTER_CODE))) {
    return res.status(403).json({ error: '邀请码不正确' });
  }

  const existing = await stmts.findUserByNickname(nickname);
  if (existing) {
    return res.status(409).json({ error: '该昵称已被注册' });
  }

  // 首个注册用户自动成为管理员
  const userCount = await stmts.countUsers();
  const is_admin = (userCount && userCount.count === 0) ? 1 : 0;

  const password_hash = bcrypt.hashSync(password, 10);
  const result = await stmts.insertUser(nickname, password_hash, is_admin);

  const user = { id: result.lastInsertRowid, nickname, is_admin, friend_code: result.friend_code };
  const token = generateToken(user);

  res.status(201).json({ user, token });
});

// POST /api/auth/login — 用户登录
router.post('/login', loginLimiter, async (req, res) => {
  const nickname = typeof req.body?.nickname === 'string' ? req.body.nickname.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!nickname || !password) {
    return res.status(400).json({ error: '昵称和密码不能为空' });
  }

  const user = await stmts.findUserByNickname(nickname);
  if (!user) {
    return res.status(401).json({ error: '昵称或密码错误' });
  }

  const valid = bcrypt.compareSync(password, user.password_hash);
  if (!valid) {
    return res.status(401).json({ error: '昵称或密码错误' });
  }

  const token = generateToken({ id: user.id, nickname: user.nickname, is_admin: user.is_admin });
  res.json({
    user: { id: user.id, nickname: user.nickname, is_admin: user.is_admin, friend_code: user.friend_code },
    token,
  });
});

// GET /api/auth/me — 获取当前用户信息（含 is_admin）
router.get('/me', authMiddleware, async (req, res) => {
  const user = await stmts.findUserById(req.user.id);
  if (!user) {
    return res.status(404).json({ error: '用户不存在' });
  }
  res.json({ user });
});

module.exports = router;
module.exports.REGISTER_CODE = REGISTER_CODE;

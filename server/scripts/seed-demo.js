#!/usr/bin/env node
/**
 * 生成独立的演示数据库（默认 server/demo-studyroom.db）。
 *
 * 设计约定：
 * - 只写入 demo 数据库（文件名必须包含 demo），不会碰真实的 server/studyroom.db；
 * - 可以重复执行：每次会清空演示库并重建一套演示数据；
 * - 日期相对「今天（北京时间）」生成，任何时间运行演示都能看到今日/本周统计；
 * - 演示账号统一密码：demo123456（管理员账号：小满）
 *
 * 用法：在仓库根目录执行 `npm run seed:demo`
 */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const demoPath = path.resolve(
  process.env.DEMO_DB_PATH || path.join(__dirname, '..', 'demo-studyroom.db')
);
if (!path.basename(demoPath).toLowerCase().includes('demo')) {
  console.error(`[seed] 拒绝写入非 demo 数据库：${demoPath}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(demoPath), { recursive: true });
process.env.LIBSQL_URL = `file:${demoPath.replace(/\\/g, '/')}`;
delete process.env.LIBSQL_AUTH_TOKEN;

const { initDB, client, closeDB } = require('../db');

// 把 UTC Date 转成北京时间 ISO 字符串（例：2026-12-20T10:00:00+08:00）
function toCstIso(date) {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}+08:00`;
}

// 相对今天（北京时间）偏移 dayOffset 天的指定时刻，返回带 +08:00 的 ISO 字符串
function demoTime(dayOffset, time) {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000 + dayOffset * DAY_MS);
  return `${shifted.toISOString().slice(0, 10)}T${time}:00+08:00`;
}

const DEMO_PASSWORD = 'demo123456';
const ROOM_PASSWORD = 'demo1234';

const USERS = [
  { id: 1, nickname: '小满', is_admin: 1, created_at: '2026-09-01T10:00:00+08:00' },
  { id: 2, nickname: '阿澈', is_admin: 0, created_at: '2026-09-03T14:20:00+08:00' },
  { id: 3, nickname: '夏至', is_admin: 0, created_at: '2026-09-08T09:10:00+08:00' },
  { id: 4, nickname: '青禾', is_admin: 0, created_at: '2026-09-12T20:00:00+08:00' },
  { id: 5, nickname: '山风', is_admin: 0, created_at: '2026-09-18T08:30:00+08:00' },
  { id: 6, nickname: '阿橘', is_admin: 0, created_at: '2026-10-02T16:45:00+08:00' },
  { id: 7, nickname: '松果', is_admin: 0, created_at: '2026-10-11T11:00:00+08:00' },
  { id: 8, nickname: '晚舟', is_admin: 0, created_at: '2026-10-20T21:15:00+08:00' },
  { id: 9, nickname: '半山', is_admin: 0, created_at: '2026-11-01T09:40:00+08:00' },
];

const ROOMS = [
  { id: 1, name: '深夜自习室', is_private: 0, password: null, creator_id: 2, created_at: demoTime(-2, '21:00') },
  { id: 2, name: '考研冲刺 · 408', is_private: 0, password: null, creator_id: 1, created_at: demoTime(-1, '08:30') },
  { id: 3, name: '晨读打卡', is_private: 0, password: null, creator_id: 3, created_at: demoTime(-1, '06:45') },
  { id: 4, name: '安静写代码', is_private: 1, password: ROOM_PASSWORD, creator_id: 1, created_at: demoTime(0, '06:00') },
  { id: 5, name: '满员模考室', is_private: 0, password: null, creator_id: 5, created_at: demoTime(0, '06:10') },
];

const MEMBERS = [
  // 房间 1
  { room_id: 1, user_id: 2, status: 'focusing', joined_at: demoTime(-2, '21:00') },
  { room_id: 1, user_id: 3, status: 'resting', joined_at: demoTime(0, '06:20') },
  { room_id: 1, user_id: 4, status: 'focusing', joined_at: demoTime(0, '06:30') },
  { room_id: 1, user_id: 5, status: 'focusing', joined_at: demoTime(0, '06:40') },
  // 房间 2
  { room_id: 2, user_id: 1, status: 'focusing', joined_at: demoTime(-1, '08:30') },
  { room_id: 2, user_id: 2, status: 'focusing', joined_at: demoTime(0, '06:15') },
  { room_id: 2, user_id: 6, status: 'resting', joined_at: demoTime(0, '06:35') },
  // 房间 3
  { room_id: 3, user_id: 3, status: 'resting', joined_at: demoTime(-1, '06:45') },
  { room_id: 3, user_id: 4, status: 'focusing', joined_at: demoTime(0, '06:10') },
  { room_id: 3, user_id: 7, status: 'focusing', joined_at: demoTime(0, '06:20') },
  // 房间 4（密码房）
  { room_id: 4, user_id: 1, status: 'resting', joined_at: demoTime(0, '06:00') },
  { room_id: 4, user_id: 7, status: 'focusing', joined_at: demoTime(0, '06:35') },
  // 房间 5（满员 8/8）
  { room_id: 5, user_id: 2, status: 'focusing', joined_at: demoTime(0, '06:10') },
  { room_id: 5, user_id: 3, status: 'focusing', joined_at: demoTime(0, '06:11') },
  { room_id: 5, user_id: 4, status: 'resting', joined_at: demoTime(0, '06:12') },
  { room_id: 5, user_id: 5, status: 'focusing', joined_at: demoTime(0, '06:13') },
  { room_id: 5, user_id: 6, status: 'focusing', joined_at: demoTime(0, '06:14') },
  { room_id: 5, user_id: 7, status: 'resting', joined_at: demoTime(0, '06:15') },
  { room_id: 5, user_id: 8, status: 'focusing', joined_at: demoTime(0, '06:16') },
  { room_id: 5, user_id: 9, status: 'focusing', joined_at: demoTime(0, '06:17') },
];

const MESSAGES = [
  { room_id: 1, user_id: 2, content: '今晚把这套高数真题收个尾。', created_at: demoTime(0, '06:32') },
  { room_id: 1, user_id: 3, content: '我先背 50 个单词，再回来做阅读。', created_at: demoTime(0, '06:35') },
  { room_id: 1, user_id: 4, content: '已开 25 分钟番茄，冲。', created_at: demoTime(0, '06:40') },
  { room_id: 1, user_id: 5, content: '操作系统第二章，有人一起吗？', created_at: demoTime(0, '06:43') },
  { room_id: 1, user_id: 2, content: '有，我刚好看到进程调度。', created_at: demoTime(0, '06:45') },
  { room_id: 2, user_id: 2, content: '408 真题选择题错了三个，心态还行。', created_at: demoTime(0, '06:40') },
  { room_id: 2, user_id: 6, content: '晚上继续数据结构。', created_at: demoTime(0, '06:50') },
  { room_id: 2, user_id: 1, content: '先把今天的两篇阅读做完，再来看错题。', created_at: demoTime(0, '07:05') },
  { room_id: 3, user_id: 3, content: '早安，今天也要把单词打卡完成。', created_at: demoTime(0, '06:20') },
  { room_id: 3, user_id: 4, content: '早，先背半小时。', created_at: demoTime(0, '06:25') },
  { room_id: 4, user_id: 1, content: '这里安静，适合把项目代码顺一遍。', created_at: demoTime(0, '06:20') },
  { room_id: 4, user_id: 7, content: '好，我写会儿算法题。', created_at: demoTime(0, '06:42') },
];

async function seed() {
  await initDB();

  // 清空演示库全部业务表（只操作 demo 库）
  for (const table of ['chat_messages', 'focus_sessions', 'room_members', 'rooms', 'user_settings', 'users']) {
    await client.execute(`DELETE FROM ${table}`);
  }
  try {
    await client.execute('DELETE FROM sqlite_sequence');
  } catch (e) { /* 没有自增序列表时忽略 */ }

  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  for (const u of USERS) {
    await client.execute({
      sql: 'INSERT INTO users (id, nickname, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?)',
      args: [u.id, u.nickname, hash, u.is_admin, u.created_at],
    });
  }

  const roomPasswordHash = bcrypt.hashSync(ROOM_PASSWORD, 10);
  for (const r of ROOMS) {
    await client.execute({
      sql: 'INSERT INTO rooms (id, name, is_private, password_hash, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [r.id, r.name, r.is_private, r.password ? roomPasswordHash : null, r.creator_id, r.created_at],
    });
  }

  for (const m of MEMBERS) {
    await client.execute({
      sql: 'INSERT INTO room_members (room_id, user_id, status, joined_at) VALUES (?, ?, ?, ?)',
      args: [m.room_id, m.user_id, m.status, m.joined_at],
    });
  }

  for (const msg of MESSAGES) {
    await client.execute({
      sql: 'INSERT INTO chat_messages (room_id, user_id, content, created_at) VALUES (?, ?, ?, ?)',
      args: [msg.room_id, msg.user_id, msg.content, msg.created_at],
    });
  }

  // 小满（演示主账号）的专注记录：用相对今天的偏移天数生成，保证今天 / 本周 / 月历 / 连续打卡都有内容
  // [相对今天的天数, 开始时刻, 分钟数, 房间ID]
  const userSessions = [
    [-19, '09:30', 25, 4],
    [-17, '19:00', 75, 4],
    [-15, '14:00', 45, 4],
    [-13, '20:00', 80, 4],
    [-13, '21:30', 50, 4],
    [-12, '10:00', 20, 4],
    [-11, '09:00', 35, 4],
    [-10, '09:00', 55, 4],
    [-9, '09:00', 80, 4],
    [-8, '10:00', 40, 4],
    [-7, '10:00', 65, 4],
    [-6, '09:00', 70, 2],
    [-5, '09:00', 55, 2],
    [-5, '11:00', 40, 2],
    [-4, '09:00', 60, 2],
    [-3, '09:00', 60, 4],
    [-3, '11:10', 50, 4],
    [-2, '09:00', 45, 4],
    [-2, '11:00', 40, 4],
    [-1, '09:00', 45, 4],
    [0, '06:30', 50, 2],
    [0, '07:40', 40, 2],
  ];

  // 其他成员今天的记录，让每个房间的排行榜都有内容
  // [用户ID, 房间ID, 相对今天的天数, 开始时刻, 分钟数]
  const otherSessions = [
    [2, 1, 0, '06:50', 60],
    [2, 2, 0, '06:40', 35],
    [3, 1, 0, '06:55', 45],
    [3, 3, 0, '06:30', 20],
    [4, 1, 0, '07:00', 75],
    [4, 3, 0, '06:35', 50],
    [5, 1, 0, '07:05', 30],
    [6, 2, 0, '07:00', 25],
    [7, 3, 0, '06:40', 30],
    [7, 4, 0, '07:20', 40],
  ];

  const allSessions = [
    ...userSessions.map(([dayOffset, time, minutes, roomId]) => ({ userId: 1, roomId, startIso: demoTime(dayOffset, time), minutes })),
    ...otherSessions.map(([userId, roomId, dayOffset, time, minutes]) => ({ userId, roomId, startIso: demoTime(dayOffset, time), minutes })),
  ];

  for (const s of allSessions) {
    const start = new Date(s.startIso);
    const end = new Date(start.getTime() + s.minutes * 60 * 1000);
    await client.execute({
      sql: 'INSERT INTO focus_sessions (user_id, room_id, start_time, end_time, duration_seconds) VALUES (?, ?, ?, ?, ?)',
      args: [s.userId, s.roomId, toCstIso(start), toCstIso(end), s.minutes * 60],
    });
  }

  await client.execute({
    sql: 'INSERT OR REPLACE INTO user_settings (user_id, weekly_goal_minutes, updated_at) VALUES (?, ?, ?)',
    args: [1, 600, demoTime(-6, '09:00')],
  });

  console.log('========================================');
  console.log(' 演示数据库已生成（独立文件，不影响真实数据）');
  console.log(` 文件: ${demoPath}`);
  console.log(` 账号: 小满 / ${DEMO_PASSWORD}（管理员，有周报与专注记录）`);
  console.log(`       阿澈 / ${DEMO_PASSWORD}（普通成员）`);
  console.log(` 密码房「安静写代码」密码: ${ROOM_PASSWORD}`);
  console.log(' 启动演示服务：在仓库根目录执行 npm run demo');
  console.log('========================================');
}

seed()
  .catch((err) => {
    console.error('[seed] 生成演示数据失败:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
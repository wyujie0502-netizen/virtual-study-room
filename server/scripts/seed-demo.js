#!/usr/bin/env node
/**
 * 生成独立的演示数据库（默认 server/demo-studyroom.db）。
 *
 * 设计约定：
 * - 只写入 demo 数据库（文件名必须包含 demo），不会碰真实的 server/studyroom.db；
 * - 可以重复执行：每次会清空演示库并重建一套演示数据；
 * - 日期相对「今天（北京时间）」生成，任何时间运行演示都能看到今日/本周统计；
 * - 演示账号统一密码：demo123456（管理员账号：小满）
 * - v5 演示数据包含：好友关系 / 好友申请 / 黑名单 / 1v1 私聊 / 学习计划三层 / 房间邀请 / 房主免密链接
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

const DAY_MS = 24 * 60 * 60 * 1000;

// 把 UTC Date 转成北京时间 ISO 字符串（例：2026-12-20T10:00:00+08:00）
function toCstIso(date) {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}+08:00`;
}

// 相对今天（北京时间）偏移 dayOffset 天的指定时刻，返回带 +08:00 的 ISO 字符串
function demoTime(dayOffset, time) {
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000 + dayOffset * DAY_MS);
  return `${shifted.toISOString().slice(0, 10)}T${time}:00+08:00`;
}

// 相对今天的日期字符串 YYYY-MM-DD（北京时间）
function dateStr(dayOffset) {
  return new Date(Date.now() + 8 * 60 * 60 * 1000 + dayOffset * DAY_MS).toISOString().slice(0, 10);
}

// UTC datetime 字符串（SQLite CURRENT_TIMESTAMP 同格式），用于邀请过期时间
function utcSqlTime(msFromNow) {
  return new Date(Date.now() + msFromNow).toISOString().slice(0, 19).replace('T', ' ');
}

const DEMO_PASSWORD = 'demo123456';
const ROOM_PASSWORD = 'demo1234';

const USERS = [
  { id: 1, nickname: '小满', is_admin: 1, friend_code: 'XM7K2P', created_at: '2026-09-01T10:00:00+08:00' },
  { id: 2, nickname: '阿澈', is_admin: 0, friend_code: 'AC9R4T', created_at: '2026-09-03T14:20:00+08:00' },
  { id: 3, nickname: '夏至', is_admin: 0, friend_code: 'XZ3M8W', created_at: '2026-09-08T09:10:00+08:00' },
  { id: 4, nickname: '青禾', is_admin: 0, friend_code: 'QH6N2Y', created_at: '2026-09-12T20:00:00+08:00' },
  { id: 5, nickname: '山风', is_admin: 0, friend_code: 'SF5J9B', created_at: '2026-09-18T08:30:00+08:00' },
  { id: 6, nickname: '阿橘', is_admin: 0, friend_code: 'AJ8D3Q', created_at: '2026-10-02T16:45:00+08:00' },
  { id: 7, nickname: '松果', is_admin: 0, friend_code: 'SG2H7C', created_at: '2026-10-11T11:00:00+08:00' },
  { id: 8, nickname: '晚舟', is_admin: 0, friend_code: 'WZ4K9M', created_at: '2026-10-20T21:15:00+08:00' },
  { id: 9, nickname: '半山', is_admin: 0, friend_code: 'BS6T3N', created_at: '2026-11-01T09:40:00+08:00' },
];

const ROOMS = [
  { id: 1, name: '深夜自习室', is_private: 0, password: null, creator_id: 2, room_code: 'SYK8M2', invite_token: 'demoinvite0000001', created_at: demoTime(-2, '21:00') },
  { id: 2, name: '考研冲刺 · 408', is_private: 0, password: null, creator_id: 1, room_code: 'KY4Z8C', invite_token: 'demoinvite0000002', created_at: demoTime(-1, '08:30') },
  { id: 3, name: '晨读打卡', is_private: 0, password: null, creator_id: 3, room_code: 'CD7X3N', invite_token: 'demoinvite0000003', created_at: demoTime(-1, '06:45') },
  { id: 4, name: '安静写代码', is_private: 1, password: ROOM_PASSWORD, creator_id: 1, room_code: 'AJ6D9P', invite_token: 'demoinvite0000004', created_at: demoTime(0, '06:00') },
  { id: 5, name: '满员模考室', is_private: 0, password: null, creator_id: 5, room_code: 'MK2W5R', invite_token: 'demoinvite0000005', created_at: demoTime(0, '06:10') },
  { id: 6, name: '早八冲刺', is_private: 1, password: ROOM_PASSWORD, creator_id: 2, room_code: 'BZ8Y4H', invite_token: 'demoinvite0000006', created_at: demoTime(0, '06:05') },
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
  // 房间 4（密码房：小满创建）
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
  // 房间 6（密码房：阿澈创建）
  { room_id: 6, user_id: 2, status: 'resting', joined_at: demoTime(0, '06:05') },
  { room_id: 6, user_id: 4, status: 'focusing', joined_at: demoTime(0, '06:18') },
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

// ==================== v5 演示：好友 / 私聊 / 邀请 / 学习计划 ====================
// 好友关系（status: accepted | pending），用 requester/addressee 表示方向
const FRIENDSHIPS = [
  { requester_id: 1, addressee_id: 2, status: 'accepted', message: '', created_at: demoTime(-40, '10:00'), updated_at: demoTime(-39, '09:00') },
  { requester_id: 1, addressee_id: 3, status: 'accepted', message: '一起背书呀', created_at: demoTime(-30, '12:00'), updated_at: demoTime(-30, '12:30') },
  { requester_id: 4, addressee_id: 1, status: 'accepted', message: '408 研友', created_at: demoTime(-25, '18:00'), updated_at: demoTime(-25, '18:20') },
  { requester_id: 8, addressee_id: 1, status: 'accepted', message: '', created_at: demoTime(-15, '20:00'), updated_at: demoTime(-15, '20:10') },
  // 收到的好友申请（阿橘 → 小满）
  { requester_id: 6, addressee_id: 1, status: 'pending', message: '小满同学，一起打卡 408 呀！', created_at: demoTime(-1, '21:30'), updated_at: demoTime(-1, '21:30') },
  // 发出的好友申请（小满 → 山风）
  { requester_id: 1, addressee_id: 5, status: 'pending', message: '一起备战考研，互相监督～', created_at: demoTime(-1, '22:10'), updated_at: demoTime(-1, '22:10') },
];

// 小满拉黑了半山（ID 9）
const USER_BLOCKS = [
  { blocker_id: 1, blocked_id: 9, created_at: demoTime(-3, '16:00') },
];

// 1v1 私聊示例（小满与阿澈 / 夏至 / 青禾）
const PRIVATE_MESSAGES = [
  { sender_id: 2, receiver_id: 1, content: '今晚还去深夜自习室吗？', created_at: demoTime(-1, '19:10'), read_at: demoTime(-1, '19:12') },
  { sender_id: 1, receiver_id: 2, content: '去，七点半到。', created_at: demoTime(-1, '19:12'), read_at: demoTime(-1, '19:13') },
  { sender_id: 2, receiver_id: 1, content: '好，我先背单词。', created_at: demoTime(-1, '19:15'), read_at: demoTime(-1, '19:16') },
  { sender_id: 3, receiver_id: 1, content: '明天早上还一起晨读吗？', created_at: demoTime(0, '06:55'), read_at: null },
  { sender_id: 2, receiver_id: 1, content: '我到了，给你留了个位置。', created_at: demoTime(0, '06:58'), read_at: null },
  { sender_id: 4, receiver_id: 1, content: '408 真题错题你整理好了吗？发我一份参考下。', created_at: demoTime(0, '07:05'), read_at: null },
  { sender_id: 1, receiver_id: 4, content: '整理好发你，稍等。', created_at: demoTime(0, '07:08'), read_at: demoTime(0, '07:09') },
];

// 房间定向邀请：收到的（含公开房免密 / 密码房非房主邀请需密码）/ 发出的
const ROOM_INVITES = [
  // 阿澈邀请小满进公开房「深夜自习室」 → 免密
  { room_id: 1, inviter_id: 2, invitee_id: 1, message: '来深夜自习室，一起把高数真题收尾。', status: 'pending', created_at: demoTime(0, '07:10'), expires_at: utcSqlTime(7 * DAY_MS), responded_at: null },
  // 青禾（非房主）邀请小满进密码房「早八冲刺」 → 需要房间密码
  { room_id: 6, inviter_id: 4, invitee_id: 1, message: '早八冲刺房，早上一起背书？', status: 'pending', created_at: demoTime(0, '07:15'), expires_at: utcSqlTime(7 * DAY_MS), responded_at: null },
  // 小满（房主）邀请晚舟进密码房「安静写代码」 → 房主邀请免密
  { room_id: 4, inviter_id: 1, invitee_id: 8, message: '安静写代码房，来一起写项目。', status: 'pending', created_at: demoTime(0, '07:20'), expires_at: utcSqlTime(7 * DAY_MS), responded_at: null },
];

// 小满的学习计划：长期目标 → 阶段目标 → 每日任务
const GOALS = [
  {
    id: 1, user_id: 1, goal_type: 'long_term', parent_id: null,
    title: '2028 考研上岸', description: '目标院校计算机专业，408 + 数学一 + 英语一 + 政治。一步一步来，不着急。',
    subject: '', start_date: dateStr(-60), deadline: dateStr(730), status: 'active', manual_progress: null, sort_order: 0,
  },
  {
    id: 2, user_id: 1, goal_type: 'stage', parent_id: 1,
    title: '408 数据结构一轮', description: '王道数据结构过一遍 + 选择题刷完，重点看树、图、排序。',
    subject: '408', start_date: dateStr(-14), deadline: dateStr(12), status: 'active', manual_progress: null, sort_order: 0,
  },
  {
    id: 3, user_id: 1, goal_type: 'stage', parent_id: 1,
    title: '408 操作系统一轮', description: '进程管理、内存管理、文件系统三大块。',
    subject: '408', start_date: dateStr(-7), deadline: dateStr(30), status: 'active', manual_progress: null, sort_order: 1,
  },
  {
    id: 4, user_id: 1, goal_type: 'stage', parent_id: 1,
    title: '英语一阅读精读 10 篇', description: '每篇精读并整理长难句和生词。',
    subject: '英语', start_date: dateStr(-10), deadline: dateStr(20), status: 'active', manual_progress: null, sort_order: 2,
  },
  {
    id: 5, user_id: 1, goal_type: 'stage', parent_id: 1,
    title: '高数基础二轮错题回顾', description: '重点回顾中值定理、级数与多元积分。',
    subject: '数学', start_date: dateStr(-5), deadline: dateStr(6), status: 'active', manual_progress: null, sort_order: 3,
  },
  {
    id: 6, user_id: 1, goal_type: 'stage', parent_id: null,
    title: '每天背 50 个考研单词', description: '独立阶段目标：不依赖长期目标，手动记录进度。',
    subject: '英语', start_date: dateStr(-20), deadline: dateStr(40), status: 'active', manual_progress: 45, sort_order: 4,
  },
];

const TASKS = [
  // 昨天（已完成）
  { user_id: 1, goal_id: 2, title: '整理本周 408 错题', subject: '408', estimated_minutes: 40, plan_date: dateStr(-1), status: 'done', completed_at: demoTime(-1, '21:20'), sort_order: 0 },
  // 今天
  { user_id: 1, goal_id: 2, title: '408 数据结构：二叉树遍历真题 20 题', subject: '408', estimated_minutes: 60, plan_date: dateStr(0), status: 'todo', completed_at: null, sort_order: 0 },
  { user_id: 1, goal_id: 4, title: '英语一 2018 Text 3 精读', subject: '英语', estimated_minutes: 45, plan_date: dateStr(0), status: 'todo', completed_at: null, sort_order: 1 },
  { user_id: 1, goal_id: 5, title: '高数：中值定理错题回顾', subject: '数学', estimated_minutes: 50, plan_date: dateStr(0), status: 'done', completed_at: demoTime(0, '08:35'), sort_order: 2 },
  { user_id: 1, goal_id: 6, title: '背 50 个考研单词', subject: '英语', estimated_minutes: 20, plan_date: dateStr(0), status: 'todo', completed_at: null, sort_order: 3 },
  // 明天
  { user_id: 1, goal_id: 3, title: '408 操作系统：进程调度选择题', subject: '408', estimated_minutes: 45, plan_date: dateStr(1), status: 'todo', completed_at: null, sort_order: 0 },
  { user_id: 1, goal_id: 4, title: '英语一 2019 Text 1 精读', subject: '英语', estimated_minutes: 40, plan_date: dateStr(1), status: 'todo', completed_at: null, sort_order: 1 },
];

async function seed() {
  await initDB();

  // 清空演示库全部业务表（只操作 demo 库；按外键依赖顺序删除）
  for (const table of [
    'chat_messages', 'room_invites', 'private_messages', 'user_blocks', 'friendships',
    'focus_sessions', 'tasks', 'goals', 'room_members', 'rooms', 'user_settings', 'users',
  ]) {
    await client.execute(`DELETE FROM ${table}`);
  }
  try {
    await client.execute('DELETE FROM sqlite_sequence');
  } catch (e) { /* 没有自增序列表时忽略 */ }

  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  for (const u of USERS) {
    await client.execute({
      sql: 'INSERT INTO users (id, nickname, password_hash, is_admin, friend_code, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [u.id, u.nickname, hash, u.is_admin, u.friend_code, u.created_at],
    });
  }

  const roomPasswordHash = bcrypt.hashSync(ROOM_PASSWORD, 10);
  for (const r of ROOMS) {
    await client.execute({
      sql: 'INSERT INTO rooms (id, name, is_private, password_hash, creator_id, room_code, invite_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      args: [r.id, r.name, r.is_private, r.password ? roomPasswordHash : null, r.creator_id, r.room_code, r.invite_token, r.created_at],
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
  // [相对今天的天数, 开始时刻, 分钟数, 房间ID, 科目, 任务标题, 正在做什么]
  const userSessions = [
    [-19, '09:30', 25, 4, null, null, null],
    [-17, '19:00', 75, 4, null, null, null],
    [-15, '14:00', 45, 4, null, null, null],
    [-13, '20:00', 80, 4, null, null, null],
    [-13, '21:30', 50, 4, null, null, null],
    [-12, '10:00', 20, 4, null, null, null],
    [-11, '09:00', 35, 4, null, null, null],
    [-10, '09:00', 55, 4, null, null, null],
    [-9, '09:00', 80, 4, null, null, null],
    [-8, '10:00', 40, 4, null, null, null],
    [-7, '10:00', 65, 4, null, null, null],
    [-6, '09:00', 70, 2, '408', '408 真题选择题', '408 真题选择题'],
    [-5, '09:00', 55, 2, '英语', '英语阅读精读', '英语一 Text 2 精读'],
    [-5, '11:00', 40, 2, '数学', '高数错题回顾', '高数：中值定理错题'],
    [-4, '09:00', 60, 2, '408', '408 真题选择题', '408 真题选择题'],
    [-3, '09:00', 60, 4, '数学', '高数基础二轮', '高数：多元积分错题'],
    [-3, '11:10', 50, 4, '英语', '英语阅读精读', '英语一 Text 1 精读'],
    [-2, '09:00', 45, 4, '408', '408 真题选择题', '408 真题错题整理'],
    [-2, '11:00', 40, 4, '政治', '马原选择题', '政治马原选择题 30 题'],
    [-1, '09:00', 45, 4, '英语', '英语阅读精读', '英语一 2017 Text 4 精读'],
    [0, '06:30', 50, 2, '408', '408 数据结构：二叉树遍历真题 20 题', '408 数据结构 二叉树真题'],
    [0, '07:40', 40, 2, '英语', '英语一 2018 Text 3 精读', '英语一 2018 Text 3 精读'],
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
    ...userSessions.map(([dayOffset, time, minutes, roomId, subject, taskTitle, activity]) => ({
      userId: 1, roomId, startIso: demoTime(dayOffset, time), minutes, subject, taskTitle, activity,
    })),
    ...otherSessions.map(([userId, roomId, dayOffset, time, minutes]) => ({
      userId, roomId, startIso: demoTime(dayOffset, time), minutes, subject: null, taskTitle: null, activity: null,
    })),
  ];

  for (const s of allSessions) {
    const start = new Date(s.startIso);
    const end = new Date(start.getTime() + s.minutes * 60 * 1000);
    await client.execute({
      sql: 'INSERT INTO focus_sessions (user_id, room_id, start_time, end_time, duration_seconds, task_title, subject, activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      args: [s.userId, s.roomId, toCstIso(start), toCstIso(end), s.minutes * 60, s.taskTitle || null, s.subject || null, s.activity || null],
    });
  }

  await client.execute({
    sql: 'INSERT OR REPLACE INTO user_settings (user_id, weekly_goal_minutes, updated_at) VALUES (?, ?, ?)',
    args: [1, 600, demoTime(-6, '09:00')],
  });

  // 好友关系 / 拉黑 / 私聊
  for (const f of FRIENDSHIPS) {
    await client.execute({
      sql: 'INSERT INTO friendships (requester_id, addressee_id, status, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [f.requester_id, f.addressee_id, f.status, f.message, f.created_at, f.updated_at],
    });
  }
  for (const b of USER_BLOCKS) {
    await client.execute({
      sql: 'INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)',
      args: [b.blocker_id, b.blocked_id, b.created_at],
    });
  }
  for (const m of PRIVATE_MESSAGES) {
    await client.execute({
      sql: 'INSERT INTO private_messages (sender_id, receiver_id, content, created_at, read_at) VALUES (?, ?, ?, ?, ?)',
      args: [m.sender_id, m.receiver_id, m.content, m.created_at, m.read_at],
    });
  }

  // 学习计划
  for (const g of GOALS) {
    await client.execute({
      sql: `INSERT INTO goals (id, user_id, goal_type, parent_id, title, description, subject, start_date, deadline, status, manual_progress, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [g.id, g.user_id, g.goal_type, g.parent_id, g.title, g.description, g.subject, g.start_date, g.deadline, g.status, g.manual_progress, g.sort_order, demoTime(-30, '09:00'), demoTime(0, '08:00')],
    });
  }
  for (const t of TASKS) {
    await client.execute({
      sql: `INSERT INTO tasks (user_id, goal_id, title, subject, estimated_minutes, plan_date, status, completed_at, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [t.user_id, t.goal_id, t.title, t.subject, t.estimated_minutes, t.plan_date, t.status, t.completed_at, t.sort_order, demoTime(-1, '22:00'), demoTime(0, '08:00')],
    });
  }

  // 房间邀请
  for (const inv of ROOM_INVITES) {
    await client.execute({
      sql: 'INSERT INTO room_invites (room_id, inviter_id, invitee_id, message, status, created_at, expires_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      args: [inv.room_id, inv.inviter_id, inv.invitee_id, inv.message, inv.status, inv.created_at, inv.expires_at, inv.responded_at],
    });
  }

  console.log('========================================');
  console.log(' 演示数据库已生成（独立文件，不影响真实数据）');
  console.log(` 文件: ${demoPath}`);
  console.log(` 账号: 小满 / ${DEMO_PASSWORD}（管理员，好友码 ${USERS[0].friend_code}）`);
  console.log(`       阿澈 / ${DEMO_PASSWORD}（普通成员，好友码 ${USERS[1].friend_code}）`);
  console.log(`       夏至 / ${DEMO_PASSWORD}（好友码 ${USERS[2].friend_code}）`);
  console.log(` 密码房「安静写代码」(房间码 ${ROOMS[3].room_code}) 密码: ${ROOM_PASSWORD}`);
  console.log(` 公开房「考研冲刺 · 408」(房间码 ${ROOMS[1].room_code})  公开房「深夜自习室」(房间码 ${ROOMS[0].room_code})`);
  console.log(` 密码房「早八冲刺」(房间码 ${ROOMS[5].room_code}) 密码: ${ROOM_PASSWORD}`);
  console.log(` 房主免密邀请链接示例: /invite/${ROOMS[1].invite_token}`);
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
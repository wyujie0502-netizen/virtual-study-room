/**
 * 虚拟自习室 · 全栈核心回归测试（无第三方测试框架）
 *
 * 用法：在 server 目录执行 `npm test`
 * 行为：自动用临时 SQLite 文件在 3199 端口启动一个独立服务进程，
 *       跑完 HTTP + Socket.IO 断言后关闭进程并删除临时数据库。
 *
 * 覆盖：个人计时器隔离 / 暂停冻结与继续 / 专注期可聊天 / 离开真正删成员（幽灵成员修复）/
 *       密码房校验与字段脱敏 / 大厅 rooms:changed 实时推送 / 周目标与月历接口 / 断线冻结重连恢复
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

let ioClient;
try {
  ({ io: ioClient } = require('socket.io-client'));
} catch (e) {
  // 复用 client 已安装的 socket.io-client（避免给 server 增加仅测试用依赖）
  ({ io: ioClient } = require('../../client/node_modules/socket.io-client'));
}

const PORT = process.env.TEST_PORT || 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const SERVER_DIR = path.join(__dirname, '..');
const DB_PATH = path.join(os.tmpdir(), `vsr-smoke-${Date.now()}.db`);
const BACKUP_DIR = path.join(os.tmpdir(), `vsr-backups-${Date.now()}`);

let passed = 0;
let failed = 0;
function check(cond, name) {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.error(`  ❌ ${name}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitHealth(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch (e) { /* 服务还没起来 */ }
    await sleep(200);
  }
  throw new Error('服务启动超时');
}

async function api(pathname, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(BASE, { auth: { token }, transports: ['websocket'], reconnection: false });
    const timer = setTimeout(() => reject(new Error('socket 连接超时')), 5000);
    s.on('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitFor(socket, event, predicate = () => true, timeoutMs = 5000) {
  if (typeof predicate !== 'function') predicate = () => true;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`等待事件 ${event} 超时`));
    }, timeoutMs);
    function handler(data) {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    }
    socket.on(event, handler);
  });
}

async function main() {
  const serverProc = spawn(process.execPath, ['index.js'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(PORT),
      LIBSQL_URL: `file:${DB_PATH}`,
      BACKUP_DIR,
      JWT_SECRET: 'smoke-test-secret',
      REGISTER_CODE: 'friend-code-2026',
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  serverProc.stdout.on('data', (d) => { serverLog += d.toString(); });
  serverProc.stderr.on('data', (d) => { serverLog += d.toString(); });

  const sockets = [];
  try {
    await waitHealth();

    console.log('\n[1] 注册配置 / 邀请码 / 安全头 / 房间基础 / 字段脱敏');
    const authConfig = await api('/api/auth/config');
    check(authConfig.status === 200 && authConfig.data.registerRequiresCode === true && authConfig.data.minPasswordLength === 6, 'auth/config 返回需要邀请码且密码最少 6 位');

    const noCodeReg = await api('/api/auth/register', { method: 'POST', body: { nickname: 'no_code_user', password: 'pass1234' } });
    check(noCodeReg.status === 403 && noCodeReg.data.error === '邀请码不正确', '不填邀请码注册被拒绝（403）');
    const wrongCodeReg = await api('/api/auth/register', { method: 'POST', body: { nickname: 'wrong_code_user', password: 'pass1234', inviteCode: 'wrong-code' } });
    check(wrongCodeReg.status === 403, '邀请码错误注册被拒绝（403）');
    const shortPwdReg = await api('/api/auth/register', { method: 'POST', body: { nickname: 'short_pwd_user', password: '12345', inviteCode: 'friend-code-2026' } });
    check(shortPwdReg.status === 400 && /6/.test(shortPwdReg.data.error || ''), '密码少于 6 位被拒绝（400）');

    const configRes = await fetch(`${BASE}/api/auth/config`);
    check(configRes.headers.get('x-content-type-options') === 'nosniff', '安全响应头 X-Content-Type-Options=nosniff 已启用');
    check(Boolean(configRes.headers.get('x-frame-options')) && !configRes.headers.get('x-powered-by'), '已设置 X-Frame-Options 且隐藏 X-Powered-By');
    const hugeRes = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'x', password: 'y'.repeat(120 * 1024) }),
    });
    check(hugeRes.status === 413, '超过 100kb 的 JSON 请求体被拒绝（413）');

    const suffix = Date.now().toString().slice(-6);
    const inviteCode = 'friend-code-2026';
    const reg1 = await api('/api/auth/register', { method: 'POST', body: { nickname: `u1_${suffix}`, password: 'pass1234', inviteCode } });
    const reg2 = await api('/api/auth/register', { method: 'POST', body: { nickname: `u2_${suffix}`, password: 'pass1234', inviteCode } });
    check(reg1.status === 201 && reg2.status === 201, '两个测试用户携带正确邀请码注册成功');
    const u1 = reg1.data.user; const t1 = reg1.data.token;
    const u2 = reg2.data.user; const t2 = reg2.data.token;

    const createRes = await api('/api/rooms', { method: 'POST', token: t1, body: { name: '冒烟测试自习室', is_private: false } });
    check(createRes.status === 201, '创建公开房间成功');
    const room1 = createRes.data.room;
    check(room1 && !('password_hash' in room1) && room1.has_password === 0, '创建返回的房间对象不含 password_hash');

    const joinRes = await api(`/api/rooms/${room1.id}/join`, { method: 'POST', token: t2, body: {} });
    check(joinRes.status === 200, 'u2 通过 HTTP 加入公开房间成功');

    const privRes = await api('/api/rooms', { method: 'POST', token: t1, body: { name: '冒烟密码房', is_private: true, password: 'abc123' } });
    const privRoom = privRes.data.room;
    check(privRes.status === 201 && privRoom.has_password === 1 && !('password_hash' in privRoom), '密码房只返回 has_password，不泄露密码哈希');

    const noPwdJoin = await api(`/api/rooms/${privRoom.id}/join`, { method: 'POST', token: t2, body: {} });
    check(noPwdJoin.status === 403, '密码房不带密码被拒绝（403）');
    const wrongPwdJoin = await api(`/api/rooms/${privRoom.id}/join`, { method: 'POST', token: t2, body: { password: 'wrong' } });
    check(wrongPwdJoin.status === 403, '密码房密码错误被拒绝（403）');
    const okPwdJoin = await api(`/api/rooms/${privRoom.id}/join`, { method: 'POST', token: t2, body: { password: 'abc123' } });
    check(okPwdJoin.status === 200 && okPwdJoin.data.room.has_password === 1 && !('password_hash' in okPwdJoin.data.room), '密码房密码正确可加入且响应已脱敏');
    await api(`/api/rooms/${privRoom.id}/leave`, { method: 'POST', token: t2, body: {} }); // 清理密码房成员记录

    const roomList = await api('/api/rooms', { token: t2 });
    check(roomList.status === 200 && roomList.data.rooms.every((r) => !('password_hash' in r)), '房间列表所有房间均不含 password_hash');

    console.log('\n[2] Socket 进房与个人计时器隔离');
    let s1 = await connectSocket(t1);
    const s2 = await connectSocket(t2);
    sockets.push(s1, s2);

    const state1P = waitFor(s1, 'room:state');
    s1.emit('room:join', { roomId: room1.id });
    const state1 = await state1P;
    check(state1.timer.phase === 'idle' && state1.room.id === room1.id, 'u1 进入房间，个人计时器初始 idle');

    const u2JoinedP = waitFor(s1, 'members:update', (list) => list.length === 2);
    const state2P = waitFor(s2, 'room:state');
    s2.emit('room:join', { roomId: room1.id });
    const state2 = await state2P;
    await u2JoinedP;
    check(state2.timer.phase === 'idle' && state2.members.length === 2, 'u2 进入房间，看到 2 名成员且自己的计时器 idle');

    // 记录各自收到的 timer:started，用于验证计时事件不会串到别人
    const s1Started = []; const s2Started = [];
    s1.on('timer:started', (d) => s1Started.push(d));
    s2.on('timer:started', (d) => s2Started.push(d));

    const started1P = waitFor(s1, 'timer:started');
    const statusFocusingP = waitFor(s2, 'member:status', (d) => d.userId === u1.id && d.status === 'focusing');
    s1.emit('timer:start', { mode: 'pomodoro', focusDuration: 5, breakDuration: 1 });
    const started1 = await started1P;
    await statusFocusingP;
    check(started1.phase === 'focusing' && started1.mode === 'pomodoro' && started1.remaining === 300, 'u1 启动个人番茄钟（5 分钟=300 秒）进入 focusing');
    check(s2Started.length === 0, 'u2 没有收到 u1 的 timer:started（计时事件只发给本人）');

    const started2P = waitFor(s2, 'timer:started');
    s2.emit('timer:start', { mode: 'stopwatch' });
    const started2 = await started2P;
    check(started2.phase === 'focusing' && started2.mode === 'stopwatch', 'u2 独立启动自己的正计时，不受 u1 番茄钟影响');
    check(s1Started.length === 1 && s2Started.length === 1, 'u1 / u2 各自只收到自己的 1 次 timer:started');

    const membersAfterBoth = await (async () => {
      const r = await api(`/api/rooms/${room1.id}`, { token: t1 });
      return r.data.members;
    })();
    check(membersAfterBoth.find((m) => m.user_id === u1.id).status === 'focusing'
      && membersAfterBoth.find((m) => m.user_id === u2.id).status === 'focusing', '两人的状态各自独立为 focusing');

    console.log('\n[3] 专注期可聊天（勿扰为本地开关）');
    const chatP = waitFor(s2, 'chat:message', (m) => m.content === '专注中也能发消息');
    s1.emit('chat:message', { content: '专注中也能发消息' });
    const msg = await chatP;
    check(msg.nickname === u1.nickname, 'u1 在专注期发出的聊天消息被 u2 正常收到');

    console.log('\n[4] 暂停冻结 / 继续恢复 / 取消与结束');
    const firstTickP = waitFor(s1, 'timer:tick', (d) => typeof d.remaining === 'number' && d.remaining < 300);
    const tick = await firstTickP;
    check(tick.phase === 'focusing' && tick.remaining <= 299, '番茄钟每秒 tick 递减');

    const pausedTickP = waitFor(s1, 'timer:tick', (d) => d.phase === 'paused');
    const pausedStatusP = waitFor(s2, 'member:status', (d) => d.userId === u1.id && d.status === 'resting');
    s1.emit('timer:pause');
    const pausedSnap = await pausedTickP;
    await pausedStatusP;
    check(pausedSnap.pausedPhase === 'focusing' && pausedSnap.pausedReason === 'user', 'u1 暂停后个人计时器进入 paused（记住原阶段 focusing）');
    check(true, 'u1 暂停时，房间里其他人只看到其状态变为 resting（看不到倒计时）');

    const pausedRemaining = pausedSnap.remaining;
    await sleep(1200);

    const resumeP = waitFor(s1, 'timer:tick', (d) => d.phase === 'focusing');
    const resumeStatusP = waitFor(s2, 'member:status', (d) => d.userId === u1.id && d.status === 'focusing');
    s1.emit('timer:resume');
    const resumedSnap = await resumeP;
    await resumeStatusP;
    check(resumedSnap.remaining === pausedRemaining, '暂停 1.2 秒后继续，剩余时间没有减少（暂停期间不计时）');
    check(true, 'u1 继续后房间里其他人看到其状态恢复 focusing');

    const cancelP = waitFor(s1, 'timer:cancelled');
    s1.emit('timer:cancel');
    const cancelData = await cancelP;
    check((cancelData.message || '').includes('取消'), 'u1 取消番茄钟成功');

    const stopP = waitFor(s2, 'timer:cancelled');
    s2.emit('timer:stop');
    const stopData = await stopP;
    check((stopData.message || '').includes('结束'), 'u2 结束自己的正计时成功');

    console.log('\n[5] 断线冻结 + 重连恢复（个人计时器）');
    let lastRemaining = 60;
    s1.on('timer:tick', (d) => { if (typeof d.remaining === 'number') lastRemaining = d.remaining; });
    const cdStartP = waitFor(s1, 'timer:started');
    s1.emit('timer:start', { mode: 'countdown', duration: 60 });
    const cdStart = await cdStartP;
    check(cdStart.mode === 'countdown' && cdStart.remaining === 60, 'u1 启动 60 秒倒计时');
    await sleep(1200); // 至少经历一次 tick
    const beforeOffline = lastRemaining;
    s1.disconnect();
    await sleep(2500); // 离线期间：个人计时器应被冻结

    s1 = await connectSocket(t1);
    sockets.push(s1);
    const rejoinP = waitFor(s1, 'room:state');
    s1.emit('room:join', { roomId: room1.id });
    const rejoinState = await rejoinP;
    check(rejoinState.timer.phase === 'focusing' && rejoinState.timer.mode === 'countdown', 'u1 重连回房间后倒计时自动恢复为 focusing');
    check(beforeOffline - rejoinState.timer.remaining <= 2, `离线 2.5 秒期间倒计时被冻结（离线前 ${beforeOffline}s，重连后 ${rejoinState.timer.remaining}s）`);

    const cdCancelP = waitFor(s1, 'timer:cancelled');
    s1.emit('timer:cancel');
    await cdCancelP;

    console.log('\n[6] 离开真正删除成员（幽灵成员修复）+ 房主转让 + 专注历史保留');
    // u2 先专注 ≥10 秒，离开时自动结算；之后房间被清空归档，个人统计也必须保留
    const u2FocusP = waitFor(s2, 'timer:started');
    s2.emit('timer:start', { mode: 'stopwatch' });
    await u2FocusP;
    await sleep(10500);
    const leftP = waitFor(s1, 'member:left', (d) => d.userId === u2.id);
    s2.emit('room:leave');
    await leftP;
    const personalAfterLeave = await api('/api/stats/personal', { token: t2 });
    check(personalAfterLeave.data.totalSeconds >= 10, 'u2 离开房间时本次 ≥10 秒专注已结算到个人统计');
    const afterLeave = await api(`/api/rooms/${room1.id}`, { token: t1 });
    check(afterLeave.data.members.length === 1 && afterLeave.data.members[0].user_id === u1.id, 'u2 离开后成员列表只剩 u1（不再残留 offline 幽灵成员）');
    check(afterLeave.data.room.member_count === 1, '房间 member_count 同步降为 1');

    const rejoin2P = waitFor(s2, 'room:state');
    s2.emit('room:join', { roomId: room1.id });
    const rejoin2 = await rejoin2P;
    check(rejoin2.members.length === 2, 'u2 可以重新加入房间');

    console.log('\n[7] 大厅实时刷新事件 rooms:changed');
    const roomsChangedP = waitFor(s2, 'rooms:changed', null, 3000);
    const extraRoom = await api('/api/rooms', { method: 'POST', token: t1, body: { name: '大厅刷新测试房', is_private: false } });
    await roomsChangedP;
    check(Boolean(extraRoom.data.room?.id), 'HTTP 创建房间后，大厅 socket 收到 rooms:changed');
    const extraDel = await api(`/api/rooms/${extraRoom.data.room.id}`, { method: 'DELETE', token: t1 });
    check(extraDel.status === 200, '清理测试房间成功');

    console.log('\n[8] 统计接口：周目标 + 月历打卡');
    const dash0 = await api('/api/stats/dashboard', { token: t1 });
    check(typeof dash0.data.weekTotalSeconds === 'number' && dash0.data.weeklyGoalMinutes === 0, 'dashboard 返回 weekTotalSeconds 与 weeklyGoalMinutes 默认值');
    const putGoal = await api('/api/stats/goal', { method: 'PUT', token: t1, body: { weeklyGoalMinutes: 600 } });
    check(putGoal.status === 200 && putGoal.data.weeklyGoalMinutes === 600, '设置周目标 600 分钟成功');
    const dash1 = await api('/api/stats/dashboard', { token: t1 });
    check(dash1.data.weeklyGoalMinutes === 600, 'dashboard 读取到周目标 600 分钟');
    const badGoal = await api('/api/stats/goal', { method: 'PUT', token: t1, body: { weeklyGoalMinutes: -1 } });
    check(badGoal.status === 400, '非法周目标被拒绝（400）');
    const cal = await api('/api/stats/calendar?month=2026-12', { token: t1 });
    check(cal.status === 200 && cal.data.month === '2026-12' && Array.isArray(cal.data.days), '月历打卡接口返回指定月份 days 数组');
    const calBad = await api('/api/stats/calendar?month=2026-13', { token: t1 });
    check(calBad.status === 200 && /^\d{4}-\d{2}$/.test(calBad.data.month), '非法月份参数回退到当前北京时间月份');

    console.log('\n[9] 最后一人离开：空房归档但个人专注历史保留');
    const ownerChangedP = waitFor(s2, 'room:ownerChanged', (d) => d.newOwnerId === u2.id);
    s1.emit('room:leave');
    await ownerChangedP;
    check(true, '房主 u1 离开，房主自动转让给 u2');
    const afterOwnerLeft = await api(`/api/rooms/${room1.id}`, { token: t2 });
    check(afterOwnerLeft.data.members.length === 1 && afterOwnerLeft.data.room.creator_id === u2.id, 'u1 离开后成员列表只剩 u2 且 creator_id 已更新');

    s2.emit('room:leave');
    await sleep(400);
    const goneRes = await api(`/api/rooms/${room1.id}`, { token: t2 });
    check(goneRes.status === 404, '最后一人离开后空房间不再出现在房间接口（404）');
    const roomsAfter = await api('/api/rooms', { token: t2 });
    check(!roomsAfter.data.rooms.some((r) => r.id === room1.id), '归档房间不再出现在大厅列表');
    const personalAfterArchive = await api('/api/stats/personal', { token: t2 });
    check(personalAfterArchive.data.totalSeconds >= 10, '空房归档后个人累计专注时长仍保留');
    const sessionsAfterArchive = await api('/api/stats/sessions', { token: t2 });
    const keptSession = sessionsAfterArchive.data.sessions.find((s) => s.roomName === '冒烟测试自习室');
    check(Boolean(keptSession) && keptSession.durationSeconds >= 10, '空房归档后最近记录仍能查到该房间的专注记录');

    console.log('\n[10] 数据备份（管理员在线备份 / 列表 / 下载 / 防穿越）');
    const backupDenied = await api('/api/admin/backup', { method: 'POST', token: t2 });
    check(backupDenied.status === 403, '普通用户不能触发数据备份（403）');
    const backupRes = await api('/api/admin/backup', { method: 'POST', token: t1 });
    const backupFile = backupRes.data.backup?.filename;
    check(backupRes.status === 201 && /^studyroom-\d{8}-\d{6}(-\d+)?\.db$/.test(backupFile || ''), '管理员创建在线备份成功并返回备份文件名');
    const backupList = await api('/api/admin/backups', { token: t1 });
    check(backupList.status === 200 && backupList.data.backups.some((b) => b.filename === backupFile), '备份列表包含刚创建的备份');
    const downloadRes = await fetch(`${BASE}/api/admin/backups/${backupFile}`, {
      headers: { Authorization: `Bearer ${t1}` },
    });
    const downloadBuf = Buffer.from(await downloadRes.arrayBuffer());
    check(downloadRes.status === 200 && downloadBuf.slice(0, 15).toString() === 'SQLite format 3', '下载的备份文件是合法 SQLite 数据库');
    const badBackupName = await api('/api/admin/backups/studyroom.db', { token: t1 });
    check(badBackupName.status === 404, '非备份命名的文件名被拒绝（404）');

    console.log('\n[11] 好友全套：好友码 / 精确搜索 / 申请 / 拉黑 / 私聊');
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const addDays = (d, n) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
    const tomorrow = addDays(today, 1);

    const reg3 = await api('/api/auth/register', { method: 'POST', body: { nickname: `u3_${suffix}`, password: 'pass1234', inviteCode } });
    const reg4 = await api('/api/auth/register', { method: 'POST', body: { nickname: `u4_${suffix}`, password: 'pass1234', inviteCode } });
    const u3 = reg3.data.user; const t3 = reg3.data.token;
    const u4 = reg4.data.user; const t4 = reg4.data.token;
    check(reg3.status === 201 && reg4.status === 201 && /^[A-Z0-9]{6}$/.test(u1.friend_code || ''), '注册接口返回 6 位好友码');

    const me1 = await api('/api/auth/me', { token: t1 });
    check(me1.data.user.friend_code === u1.friend_code, '登录态 /auth/me 返回 friend_code');
    const fr0 = await api('/api/friends', { token: t1 });
    check(fr0.status === 200 && fr0.data.myCode === u1.friend_code && Array.isArray(fr0.data.friends) && Array.isArray(fr0.data.incomingRequests) && Array.isArray(fr0.data.blocked), 'GET /friends 返回好友码与好友/申请/黑名单结构');

    const searchByCode = await api(`/api/friends/search?q=${u2.friend_code}`, { token: t1 });
    check(searchByCode.status === 200 && searchByCode.data.user?.id === u2.id && searchByCode.data.relation === 'none', '按好友码精确搜索到用户');
    const searchByNickname = await api(`/api/friends/search?q=${encodeURIComponent(u2.nickname)}`, { token: t1 });
    check(searchByNickname.status === 200 && searchByNickname.data.user?.id === u2.id, '按完整昵称精确搜索到用户');
    const searchPartial = await api(`/api/friends/search?q=${encodeURIComponent(u2.nickname.slice(0, 4))}`, { token: t1 });
    check(searchPartial.status === 200 && searchPartial.data.user === null, '昵称只支持完整精确匹配（模糊片段搜不到）');
    const longNickname = `long_${suffix}_${'x'.repeat(8)}`;
    const regLong = await api('/api/auth/register', { method: 'POST', body: { nickname: longNickname, password: 'pass1234', inviteCode } });
    const searchLongNickname = await api(`/api/friends/search?q=${encodeURIComponent(longNickname)}`, { token: t1 });
    check(longNickname.length === 20 && regLong.status === 201 && searchLongNickname.status === 200 && searchLongNickname.data.user?.id === regLong.data.user?.id, '20 字合法昵称也能按完整昵称精确搜索');

    const req12 = await api('/api/friends/requests', { method: 'POST', token: t1, body: { userId: u2.id, message: '一起复习' } });
    check(req12.status === 201 && req12.data.request?.id, 'u1 向 u2 发送好友申请（带备注）');
    const searchPendingOut = await api(`/api/friends/search?q=${u2.friend_code}`, { token: t1 });
    check(searchPendingOut.data.relation === 'pending_out', '搜索接口反映 pending_out 关系');
    const fr2Pending = await api('/api/friends', { token: t2 });
    check(fr2Pending.data.incomingRequests.some((r) => r.from.id === u1.id && r.message === '一起复习'), 'u2 收到 u1 的好友申请与备注');
    const fr1Out = await api('/api/friends', { token: t1 });
    check(fr1Out.data.outgoingRequests.some((r) => r.to.id === u2.id), 'u1 的发出申请列表包含 u2');
    const accept12 = await api(`/api/friends/requests/${req12.data.request.id}/accept`, { method: 'POST', token: t2 });
    check(accept12.status === 200 && accept12.data.success === true, 'u2 同意好友申请');
    const fr1AfterAccept = await api('/api/friends', { token: t1 });
    const fr2AfterAccept = await api('/api/friends', { token: t2 });
    check(fr1AfterAccept.data.friends.some((f) => f.userId === u2.id) && fr2AfterAccept.data.friends.some((f) => f.userId === u1.id), '双方好友列表互相出现');

    const delFriend = await api(`/api/friends/${u2.id}`, { method: 'DELETE', token: t1 });
    const fr1AfterDel = await api('/api/friends', { token: t1 });
    check(delFriend.status === 200 && !fr1AfterDel.data.friends.some((f) => f.userId === u2.id), '删除好友后好友列表移除对方');

    const req21 = await api('/api/friends/requests', { method: 'POST', token: t2, body: { userId: u1.id } });
    const reject21 = await api(`/api/friends/requests/${req21.data.request.id}/reject`, { method: 'POST', token: t1 });
    check(req21.status === 201 && reject21.status === 200, '拒绝好友申请成功');
    const req21Retry = await api('/api/friends/requests', { method: 'POST', token: t2, body: { userId: u1.id, message: '再试一次' } });
    const withdraw21 = await api(`/api/friends/requests/${req21Retry.data.request?.id}`, { method: 'DELETE', token: t2 });
    const fr2AfterWithdraw = await api('/api/friends', { token: t2 });
    check(req21Retry.status === 201 && withdraw21.status === 200 && fr2AfterWithdraw.data.outgoingRequests.length === 0, '被拒绝后可重新申请，也可撤回申请');

    // 与 u3：接受、拉黑、解除拉黑、双向申请自动通过
    const req13 = await api('/api/friends/requests', { method: 'POST', token: t1, body: { userId: u3.id } });
    const accept13 = await api(`/api/friends/requests/${req13.data.request.id}/accept`, { method: 'POST', token: t3 });
    check(accept13.status === 200, 'u1 与 u3 成为好友');
    const block13 = await api(`/api/friends/block/${u3.id}`, { method: 'POST', token: t1 });
    const fr1AfterBlock = await api('/api/friends', { token: t1 });
    const searchBlocked = await api(`/api/friends/search?q=${u3.friend_code}`, { token: t1 });
    const searchBlockedBy = await api(`/api/friends/search?q=${u1.friend_code}`, { token: t3 });
    const reqBlocked = await api('/api/friends/requests', { method: 'POST', token: t3, body: { userId: u1.id } });
    check(block13.status === 200 && !fr1AfterBlock.data.friends.some((f) => f.userId === u3.id) && fr1AfterBlock.data.blocked.some((b) => b.userId === u3.id), '拉黑同时解除好友并出现在黑名单');
    check(searchBlocked.data.relation === 'blocked_by_me' && searchBlockedBy.data.relation === 'blocked' && reqBlocked.status === 403, '拉黑后双方关系与申请均被限制');
    const unblock13 = await api(`/api/friends/block/${u3.id}`, { method: 'DELETE', token: t1 });
    const searchAfterUnblock = await api(`/api/friends/search?q=${u3.friend_code}`, { token: t1 });
    check(unblock13.status === 200 && searchAfterUnblock.data.relation === 'none', '解除拉黑后可重新申请');
    const req31 = await api('/api/friends/requests', { method: 'POST', token: t3, body: { userId: u1.id } });
    const autoAccept = await api('/api/friends/requests', { method: 'POST', token: t1, body: { userId: u3.id } });
    check(req31.status === 201 && autoAccept.status === 200 && autoAccept.data.autoAccepted === true, '双方互相发申请时自动成为好友');
    // u3 与 u4 成为好友，供后续邀请测试使用
    const req34 = await api('/api/friends/requests', { method: 'POST', token: t3, body: { userId: u4.id } });
    const accept34 = await api(`/api/friends/requests/${req34.data.request.id}/accept`, { method: 'POST', token: t4 });
    check(req34.status === 201 && accept34.status === 200, 'u3 与 u4 成为好友');

    // 1v1 私聊
    const chatNonFriend = await api(`/api/friends/chats/${u4.id}/messages`, { method: 'POST', token: t1, body: { content: '不该成功' } });
    check(chatNonFriend.status === 403, '非好友不能发私聊（403）');
    const sendPm = await api(`/api/friends/chats/${u3.id}/messages`, { method: 'POST', token: t1, body: { content: '私聊你好' } });
    check(sendPm.status === 201 && sendPm.data.message?.fromMe === true, '好友之间可发送 1v1 私聊');
    const fr3Unread = await api('/api/friends', { token: t3 });
    check(fr3Unread.data.friends.find((f) => f.userId === u1.id)?.unreadCount === 1, '接收方好友列表显示 1 条未读私聊');
    const chatHistory = await api(`/api/friends/chats/${u1.id}/messages`, { token: t3 });
    const lastMsg = chatHistory.data.messages?.[chatHistory.data.messages.length - 1];
    check(chatHistory.status === 200 && lastMsg?.content === '私聊你好' && lastMsg?.fromMe === false, '拉取私聊记录并区分 fromMe');
    const fr3AfterRead = await api('/api/friends', { token: t3 });
    check(fr3AfterRead.data.friends.find((f) => f.userId === u1.id)?.unreadCount === 0, '拉取记录后未读清零');

    console.log('\n[12] 房间码 / 房主免密邀请链接 / 定向邀请权限');
    const pubARes = await api('/api/rooms', { method: 'POST', token: t1, body: { name: 'v5公开邀请测试房', is_private: false } });
    const roomA = pubARes.data.room;
    check(pubARes.status === 201 && /^[A-Z0-9]{6}$/.test(roomA.room_code || '') && typeof roomA.invite_token === 'string' && roomA.invite_token.length > 8, '创建房间生成 6 位房间码与房主邀请令牌');
    const roomAAsU2 = await api(`/api/rooms/${roomA.id}`, { token: t2 });
    check(roomAAsU2.status === 200 && !('invite_token' in roomAAsU2.data.room), '非房主查看房间不泄露 invite_token');
    const noPwdCreate = await api('/api/rooms', { method: 'POST', token: t1, body: { name: '缺少密码的密码房', is_private: true } });
    check(noPwdCreate.status === 400, '密码房未设置密码时被拒绝（只保留公开房/密码房两种）');

    const codeLookup = await api(`/api/rooms/code/${roomA.room_code}`, { token: t2 });
    check(codeLookup.status === 200 && codeLookup.data.room.id === roomA.id && !('invite_token' in codeLookup.data.room), '通过 6 位房间码可查到房间');
    const resetCodeDenied = await api(`/api/rooms/${roomA.id}/room-code/reset`, { method: 'POST', token: t2 });
    check(resetCodeDenied.status === 403, '非房主不能重置房间码（403）');
    const resetCode = await api(`/api/rooms/${roomA.id}/room-code/reset`, { method: 'POST', token: t1 });
    const oldCodeLookup = await api(`/api/rooms/code/${roomA.room_code}`, { token: t2 });
    const newCodeLookup = await api(`/api/rooms/code/${resetCode.data.room_code}`, { token: t2 });
    check(resetCode.status === 200 && resetCode.data.room_code !== roomA.room_code && oldCodeLookup.status === 404 && newCodeLookup.status === 200, '房主重置房间码后旧码失效、新码可用');
    roomA.room_code = resetCode.data.room_code;

    const resetLinkDenied = await api(`/api/rooms/${roomA.id}/invite-link/reset`, { method: 'POST', token: t2 });
    check(resetLinkDenied.status === 403, '非房主不能重置邀请链接（403）');
    const resetLink = await api(`/api/rooms/${roomA.id}/invite-link/reset`, { method: 'POST', token: t1 });
    const oldLinkGet = await api(`/api/rooms/invite/${roomA.invite_token}`, { token: t2 });
    const newLinkGet = await api(`/api/rooms/invite/${resetLink.data.invite_token}`, { token: t2 });
    check(resetLink.status === 200 && resetLink.data.invite_token !== roomA.invite_token && oldLinkGet.status === 404 && newLinkGet.status === 200, '重置房主邀请链接后旧链接失效、新链接可用');
    roomA.invite_token = resetLink.data.invite_token;
    const joinByOwnerLink = await api(`/api/rooms/invite/${roomA.invite_token}/join`, { method: 'POST', token: t2 });
    check(joinByOwnerLink.status === 200 && joinByOwnerLink.data.joined === true && joinByOwnerLink.data.room.id === roomA.id, '房主邀请链接可免密加入房间');

    // 公开房定向邀请：房主/成员均可发，且免密
    const invite13 = await api(`/api/rooms/${roomA.id}/invites`, { method: 'POST', token: t1, body: { inviteeId: u3.id, message: '来公开房' } });
    const invite13Dup = await api(`/api/rooms/${roomA.id}/invites`, { method: 'POST', token: t1, body: { inviteeId: u3.id } });
    check(invite13.status === 201 && invite13.data.invite?.requiresPassword === false && invite13Dup.status === 409, '公开房邀请免密，重复邀请返回 409');
    const inviteByNonFriend = await api(`/api/rooms/${roomA.id}/invites`, { method: 'POST', token: t2, body: { inviteeId: u4.id } });
    check(inviteByNonFriend.status === 403, '只能向好友发定向邀请（非好友 403）');
    const wrongInviteeAccept = await api(`/api/invites/${invite13.data.invite.id}/accept`, { method: 'POST', token: t4, body: {} });
    check(wrongInviteeAccept.status === 403, '非被邀请人不能处理邀请（403）');
    const invitesForU3 = await api('/api/invites', { token: t3 });
    check(invitesForU3.data.invites.some((i) => i.id === invite13.data.invite.id && i.status === 'pending'), '被邀请人收到 pending 邀请');
    const accept13Invite = await api(`/api/invites/${invite13.data.invite.id}/accept`, { method: 'POST', token: t3, body: {} });
    check(accept13Invite.status === 200 && accept13Invite.data.room.id === roomA.id, '接受公开房免密邀请并加入');
    const invite34 = await api(`/api/rooms/${roomA.id}/invites`, { method: 'POST', token: t3, body: { inviteeId: u4.id, message: '普通成员邀请' } });
    const accept34Invite = await api(`/api/invites/${invite34.data.invite.id}/accept`, { method: 'POST', token: t4, body: {} });
    check(invite34.status === 201 && invite34.data.invite?.requiresPassword === false && accept34Invite.status === 200, '公开房普通成员发出的邀请同样免密');

    // 密码房定向邀请：房主邀请免密；非房主邀请需要输入房间密码
    const pwdRoomRes = await api('/api/rooms', { method: 'POST', token: t1, body: { name: 'v5密码邀请测试房', is_private: true, password: 'secret123' } });
    const roomB = pwdRoomRes.data.room;
    check(pwdRoomRes.status === 201 && roomB.has_password === 1 && !('password_hash' in roomB), '创建密码房成功且不泄露密码哈希');
    const invOwnerB = await api(`/api/rooms/${roomB.id}/invites`, { method: 'POST', token: t1, body: { inviteeId: u3.id } });
    check(invOwnerB.status === 201 && invOwnerB.data.invite?.requiresPassword === false, '密码房房主发出的定向邀请免密');
    const accOwnerB = await api(`/api/invites/${invOwnerB.data.invite.id}/accept`, { method: 'POST', token: t3, body: {} });
    check(accOwnerB.status === 200, '被邀请人免密接受密码房房主邀请');
    const invMemberB = await api(`/api/rooms/${roomB.id}/invites`, { method: 'POST', token: t3, body: { inviteeId: u4.id } });
    check(invMemberB.status === 201 && invMemberB.data.invite?.requiresPassword === true, '密码房非房主发出的邀请标记为需要密码');
    const accMemberNoPwd = await api(`/api/invites/${invMemberB.data.invite.id}/accept`, { method: 'POST', token: t4, body: {} });
    const accMemberWrongPwd = await api(`/api/invites/${invMemberB.data.invite.id}/accept`, { method: 'POST', token: t4, body: { password: 'wrong' } });
    const accMemberOkPwd = await api(`/api/invites/${invMemberB.data.invite.id}/accept`, { method: 'POST', token: t4, body: { password: 'secret123' } });
    check(accMemberNoPwd.status === 403 && accMemberWrongPwd.status === 403 && accMemberOkPwd.status === 200 && accMemberOkPwd.data.room.id === roomB.id, '密码房非房主邀请需输入正确房间密码才能加入');
    const declInvite = await api(`/api/rooms/${roomB.id}/invites`, { method: 'POST', token: t3, body: { inviteeId: u4.id } });
    // u4 已在房间，不能再邀请
    check(declInvite.status === 400, '已被邀请进房的成员不会重复收到邀请（400）');

    console.log('\n[13] 学习计划：三层目标 / 自动进度 / 顺延');
    const plans0 = await api('/api/plans', { token: t1 });
    check(plans0.status === 200 && plans0.data.today === today && plans0.data.tomorrow === tomorrow && Array.isArray(plans0.data.longTermGoals) && Array.isArray(plans0.data.stageGoals) && Array.isArray(plans0.data.tasks), 'GET /plans 返回今天/明天与三层列表');
    const lgRes = await api('/api/plans/goals', { method: 'POST', token: t1, body: { goalType: 'long_term', title: 'v5长期目标', manualProgress: 20, deadline: addDays(today, 100) } });
    const lgId = lgRes.data.goal?.id;
    check(lgRes.status === 201 && lgId, '创建长期目标成功');
    const sgRes = await api('/api/plans/goals', { method: 'POST', token: t1, body: { goalType: 'stage', parentId: lgId, title: 'v5阶段目标', subject: '408', manualProgress: 50, deadline: tomorrow } });
    const sgId = sgRes.data.goal?.id;
    const manualStageRes = await api('/api/plans/goals', { method: 'POST', token: t1, body: { goalType: 'stage', title: '独立手动阶段', manualProgress: 70 } });
    const manualLongRes = await api('/api/plans/goals', { method: 'POST', token: t1, body: { goalType: 'long_term', title: '独立长期手动', manualProgress: 30 } });
    check(sgRes.status === 201 && manualStageRes.status === 201 && manualLongRes.status === 201, '创建阶段目标与独立目标成功');
    let planView = (await api('/api/plans', { token: t1 })).data;
    let sgView = planView.stageGoals.find((g) => g.id === sgId);
    let lgView = planView.longTermGoals.find((g) => g.id === lgId);
    check(sgView?.progress === 50 && sgView?.daysLeft === 1 && lgView?.progress === 50 && lgView?.stageCount === 1, '阶段目标无任务时用手动进度，长期目标取关联阶段平均');
    check(planView.stageGoals.find((g) => g.id === manualStageRes.data.goal.id)?.progress === 70 && planView.longTermGoals.find((g) => g.id === manualLongRes.data.goal.id)?.progress === 30, '独立目标使用手动进度兜底');

    const task1Res = await api('/api/plans/tasks', { method: 'POST', token: t1, body: { title: 'v5任务1', subject: '408', estimatedMinutes: 60, planDate: today, goalId: sgId } });
    const task2Res = await api('/api/plans/tasks', { method: 'POST', token: t1, body: { title: 'v5任务2', subject: '数学', estimatedMinutes: 30, planDate: tomorrow, goalId: sgId } });
    const task1 = task1Res.data.task; const task2 = task2Res.data.task;
    check(task1Res.status === 201 && task2Res.status === 201, '创建今天/明天每日任务成功');
    planView = (await api('/api/plans', { token: t1 })).data;
    sgView = planView.stageGoals.find((g) => g.id === sgId);
    lgView = planView.longTermGoals.find((g) => g.id === lgId);
    check(sgView?.taskTotal === 2 && sgView?.taskDone === 0 && sgView?.progress === 0 && lgView?.progress === 0, '阶段目标有关联任务后进度改为完成数/总数，长期目标联动');
    await api(`/api/plans/tasks/${task1.id}`, { method: 'PUT', token: t1, body: { status: 'done' } });
    planView = (await api('/api/plans', { token: t1 })).data;
    sgView = planView.stageGoals.find((g) => g.id === sgId);
    lgView = planView.longTermGoals.find((g) => g.id === lgId);
    check(sgView?.taskDone === 1 && sgView?.progress === 50 && lgView?.progress === 50, '切换任务完成后阶段目标与长期目标进度自动更新');
    const task3Res = await api('/api/plans/tasks', { method: 'POST', token: t1, body: { title: 'v5今天待顺延', planDate: today } });
    const rollover = await api('/api/plans/tasks/rollover', { method: 'POST', token: t1, body: { fromDate: today } });
    planView = (await api('/api/plans', { token: t1 })).data;
    const rolledTask = planView.tasks.find((t) => t.id === task3Res.data.task?.id);
    check(rollover.status === 200 && rollover.data.moved === 1 && rolledTask?.planDate === tomorrow, '一键顺延只把今天未完成任务移到明天');
    const plansU2 = await api('/api/plans', { token: t2 });
    check(!plansU2.data.longTermGoals.some((g) => g.id === lgId) && !plansU2.data.tasks.some((t) => t.id === task1?.id), '学习计划仅自己可见（其他用户读不到）');
    const delGoal = await api(`/api/plans/goals/${manualStageRes.data.goal.id}`, { method: 'DELETE', token: t1 });
    check(delGoal.status === 200, '删除目标成功');

    console.log('\n[14] Socket：正在做什么 / 任务专注 / 隐私可见性 / 私聊实时');
    const su1 = await connectSocket(t1);
    const su3 = await connectSocket(t3);
    sockets.push(su1, su3);
    const stateA1P = waitFor(su1, 'room:state');
    su1.emit('room:join', { roomId: roomA.id });
    const stateA1 = await stateA1P;
    const stateA3P = waitFor(su3, 'room:state');
    su3.emit('room:join', { roomId: roomA.id });
    const stateA3 = await stateA3P;
    check(stateA1.room.id === roomA.id && stateA1.room.invite_token === roomA.invite_token, '房主 room:state 携带专属 invite_token');
    check(!('invite_token' in stateA3.room), '同房非房主 room:state 不泄露 invite_token');

    const focusTaskRes = await api('/api/plans/tasks', { method: 'POST', token: t1, body: { title: 'v5专注任务', subject: '408', estimatedMinutes: 30, planDate: today } });
    const focusTask = focusTaskRes.data.task;
    const u1FocusMembersP = waitFor(su3, 'members:update', (list) => {
      const m = list.find((x) => x.userId === u1.id);
      return m && m.status === 'focusing' && m.activity === '二叉树真题';
    });
    const startActivityP = waitFor(su1, 'timer:started');
    su1.emit('timer:start', { mode: 'stopwatch', activity: '二叉树真题', activityVisible: true, taskId: focusTask.id });
    const startedAct = await startActivityP;
    await u1FocusMembersP;
    check(startedAct.activity === '二叉树真题' && startedAct.activityVisible === true && startedAct.taskId === focusTask.id && startedAct.taskTitle === 'v5专注任务' && startedAct.taskSubject === '408', 'timer:started 返回 activity / taskId / taskTitle / taskSubject');
    check(true, '同房成员在 focusing 时能看到具体活动内容');

    const updHiddenP = waitFor(su1, 'timer:activityUpdated', (d) => d.activityVisible === false && d.activity === '408 图论');
    const actHiddenP = waitFor(su3, 'member:activity', (d) => d.userId === u1.id && d.activityVisible === false && d.activity === null);
    const membersHiddenP = waitFor(su3, 'members:update', (list) => {
      const m = list.find((x) => x.userId === u1.id);
      return m && m.status === 'focusing' && m.activity === null;
    });
    su1.emit('timer:activity', { activity: '408 图论', activityVisible: false });
    await updHiddenP; await actHiddenP; await membersHiddenP;
    check(true, '专注中可修改正在做什么并切到不可见，其他成员看不到具体内容');

    const updVisibleP = waitFor(su1, 'timer:activityUpdated', (d) => d.activityVisible === true && d.activity === '408 图论' && d.taskId === focusTask.id);
    const actVisibleP = waitFor(su3, 'member:activity', (d) => d.userId === u1.id && d.activityVisible === true && d.activity === '408 图论');
    su1.emit('timer:activity', { activity: '408 图论', activityVisible: true, taskId: focusTask.id });
    await updVisibleP; await actVisibleP;
    check(true, '切回可见并切换关联任务后实时广播给同房成员');

    const privSocketP = waitFor(su3, 'private:message', (m) => m.content === 'socket 私聊测试' && m.fromMe === false);
    await api(`/api/friends/chats/${u3.id}/messages`, { method: 'POST', token: t1, body: { content: 'socket 私聊测试' } });
    const pmEvent = await privSocketP;
    check(pmEvent.senderId === u1.id && pmEvent.senderNickname === u1.nickname, '1v1 私聊实时 private:message 只推给接收方');

    await sleep(10600);
    const stopMembersP = waitFor(su3, 'members:update', (list) => {
      const m = list.find((x) => x.userId === u1.id);
      return m && m.status !== 'focusing' && !m.activity;
    });
    const stopActP = waitFor(su1, 'timer:cancelled');
    su1.emit('timer:stop');
    const stopAct = await stopActP;
    await stopMembersP;
    check((stopAct.message || '').includes('结束'), 'u1 结束正计时并结算专注记录');
    const idleErrP = waitFor(su1, 'error', (d) => String(d.message || '').includes('只有专注中'));
    su1.emit('timer:activity', { activity: '闲着改一下' });
    await idleErrP;
    check(true, '非专注态修改正在做什么会被拒绝');

    const plansAfterFocus = (await api('/api/plans', { token: t1 })).data;
    const focusedTask = plansAfterFocus.tasks.find((t) => t.id === focusTask.id);
    check(focusedTask && focusedTask.focusedSeconds >= 10, '每日任务累计已专注时长（≥10 秒）');
    const dashAfterFocus = await api('/api/stats/dashboard', { token: t1 });
    check(Array.isArray(dashAfterFocus.data.subjectStats) && dashAfterFocus.data.subjectStats.some((s) => s.subject === '408' && s.totalSeconds >= 10 && typeof s.percent === 'number'), 'dashboard 返回本周科目专注占比 subjectStats');
    const sessionsAfterFocus = await api('/api/stats/sessions', { token: t1 });
    const focusSession = sessionsAfterFocus.data.sessions.find((s) => s.taskId === focusTask.id);
    check(Boolean(focusSession) && focusSession.taskTitle === 'v5专注任务' && focusSession.subject === '408' && focusSession.activity === '408 图论', '专注记录写入 taskId / taskTitle / subject / activity');

    const focusTaskBRes = await api('/api/plans/tasks', { method: 'POST', token: t1, body: { title: 'v5专注任务B', subject: '数学', estimatedMinutes: 30, planDate: today } });
    const focusTaskB = focusTaskBRes.data.task;

    // 暂停中结束：暂停前的 running 时长保留，暂停间隔不能计入 focus_sessions
    const pausedStartP = waitFor(su1, 'timer:started');
    su1.emit('timer:start', { mode: 'stopwatch', activity: '暂停结算测试', activityVisible: false, taskId: focusTask.id });
    await pausedStartP;
    await sleep(11000);
    const pausedStopwatchTickP = waitFor(su1, 'timer:tick', (d) => d.phase === 'paused' && d.pausedReason === 'user');
    su1.emit('timer:pause');
    await pausedStopwatchTickP;
    await sleep(3500);
    const pausedStopP = waitFor(su1, 'timer:cancelled');
    su1.emit('timer:stop');
    await pausedStopP;
    const sessionsAfterPaused = await api('/api/stats/sessions?limit=50', { token: t1 });
    const pausedSession = sessionsAfterPaused.data.sessions.find((s) => s.activity === '暂停结算测试');
    check(Boolean(pausedSession) && pausedSession.durationSeconds >= 10 && pausedSession.durationSeconds <= 13, '暂停后直接结束正计时不会把暂停间隔计入专注时长');

    // 任务 A → 任务 B：切换点结算 A，后续时间单独归 B，不能把整段都归到最后一个任务
    const splitStartP = waitFor(su1, 'timer:started');
    su1.emit('timer:start', { mode: 'stopwatch', activity: '任务分段A', activityVisible: true, taskId: focusTask.id });
    await splitStartP;
    await sleep(11000);
    const splitActivityP = waitFor(su1, 'timer:activityUpdated', (d) => d.taskId === focusTaskB.id && d.activity === '任务分段B');
    su1.emit('timer:activity', { taskId: focusTaskB.id, activity: '任务分段B' });
    await splitActivityP;
    await sleep(11000);
    const splitStopP = waitFor(su1, 'timer:cancelled');
    su1.emit('timer:stop');
    await splitStopP;
    const sessionsAfterSplit = await api('/api/stats/sessions?limit=50', { token: t1 });
    const segmentA = sessionsAfterSplit.data.sessions.find((s) => s.activity === '任务分段A');
    const segmentB = sessionsAfterSplit.data.sessions.find((s) => s.activity === '任务分段B');
    check(Boolean(segmentA) && Boolean(segmentB)
      && segmentA.taskId === focusTask.id && segmentB.taskId === focusTaskB.id
      && segmentA.durationSeconds >= 10 && segmentA.durationSeconds <= 13
      && segmentB.durationSeconds >= 10 && segmentB.durationSeconds <= 13,
    '专注中切换任务会分别结算两段时长，不会全部归到最后一个任务');

    console.log(`\n===== 测试结果：通过 ${passed} 项，失败 ${failed} 项 =====`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('\n[测试异常]', err.message || err);
    console.error('----- 服务端日志 -----\n' + serverLog.slice(-3000));
    process.exitCode = 1;
  } finally {
    for (const s of sockets) {
      try { s.disconnect(); } catch (e) { /* ignore */ }
    }
    try { serverProc.kill(); } catch (e) { /* ignore */ }
    await sleep(500);
    for (const suffix of ['', '-shm', '-wal']) {
      const f = DB_PATH + suffix;
      for (let i = 0; i < 5; i++) {
        try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
          break;
        } catch (e) {
          await sleep(200);
        }
      }
    }
    try { fs.rmSync(BACKUP_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    // 提前结束进程，避免残留的 socket.io 客户端/服务器定时器挂住
    process.exit(process.exitCode || 0);
  }
}

main();
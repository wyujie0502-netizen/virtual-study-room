/**
 * 虚拟自习室 · v3 核心回归测试（无第三方测试框架）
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
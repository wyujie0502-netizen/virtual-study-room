#!/usr/bin/env node
/**
 * 使用独立演示数据库启动本地服务（不读取/修改真实的 server/studyroom.db）。
 * 先执行 `npm run seed:demo` 生成演示数据库，再执行 `npm run demo`。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const demoPath = path.resolve(
  process.env.DEMO_DB_PATH || path.join(__dirname, '..', 'demo-studyroom.db')
);
if (!fs.existsSync(demoPath)) {
  console.error('[demo] 还没有演示数据库，请先在仓库根目录执行：npm run seed:demo');
  process.exit(1);
}

const env = {
  ...process.env,
  LIBSQL_URL: `file:${demoPath.replace(/\\/g, '/')}`,
};
delete env.LIBSQL_AUTH_TOKEN;

console.log(`[demo] 使用演示数据库: ${demoPath}`);
console.log(`[demo] 演示账号: 小满 / demo123456（管理员）`);

const child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
  cwd: path.join(__dirname, '..'),
  env,
  stdio: 'inherit',
});

child.on('exit', (code) => process.exit(code ?? 0));
child.on('error', (err) => {
  console.error('[demo] 启动失败:', err.message);
  process.exit(1);
});
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
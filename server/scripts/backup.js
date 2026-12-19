#!/usr/bin/env node
// 命令行备份：node server/scripts/backup.js
// Docker 中：docker compose exec studyroom node server/scripts/backup.js
const { initDB, closeDB } = require('../db');
const { createBackup } = require('../backup');

(async () => {
  try {
    await initDB();
    const info = await createBackup();
    console.log(`[备份成功] ${info.filename} (${info.size} 字节, ${info.createdAt})`);
  } catch (e) {
    console.error('[备份失败]', e.message || e);
    process.exitCode = 1;
  } finally {
    await closeDB();
    // libsql 内部可能仍有定时器/句柄，显式退出避免脚本挂住
    process.exit(process.exitCode || 0);
  }
})();
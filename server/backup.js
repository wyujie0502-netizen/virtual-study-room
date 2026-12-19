const fs = require('fs');
const path = require('path');
const { client, isLocalDb, dbFilePath } = require('./db');

const BACKUP_NAME_RE = /^studyroom-\d{8}-\d{6}(?:-\d+)?\.db$/;
const MAX_BACKUPS = 7;

function getBackupDir() {
  if (!isLocalDb || !dbFilePath) return null;
  if (process.env.BACKUP_DIR && process.env.BACKUP_DIR.trim()) {
    return path.resolve(process.env.BACKUP_DIR.trim());
  }
  return path.join(path.dirname(dbFilePath), 'backups');
}

function beijingStamp() {
  const d = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(); // 2026-12-19T20:33:36.781Z（已偏移到北京时间）
  return `${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 19).replace(/:/g, '')}`; // YYYYMMDD-HHmmss
}

function pruneBackups(dir) {
  const files = fs.readdirSync(dir)
    .filter((name) => BACKUP_NAME_RE.test(name))
    .sort((a, b) => b.localeCompare(a));
  for (const old of files.slice(MAX_BACKUPS)) {
    try { fs.unlinkSync(path.join(dir, old)); } catch (e) { /* 忽略清理失败 */ }
  }
}

// 在线创建一致性备份：SQLite `VACUUM INTO`，不阻塞读，自动压实碎片
async function createBackup() {
  const dir = getBackupDir();
  if (!dir) {
    const err = new Error('当前数据库不是本地 SQLite（file:），不支持在线备份');
    err.status = 400;
    throw err;
  }
  fs.mkdirSync(dir, { recursive: true });

  const base = `studyroom-${beijingStamp()}`;
  let filename = `${base}.db`;
  let seq = 1;
  while (fs.existsSync(path.join(dir, filename))) {
    filename = `${base}-${seq++}.db`;
  }
  const fullPath = path.join(dir, filename);
  const sqlPath = fullPath.replace(/\\/g, '/').replace(/'/g, "''");

  await client.execute(`VACUUM INTO '${sqlPath}'`);
  const stat = fs.statSync(fullPath);
  pruneBackups(dir);
  return {
    filename,
    size: stat.size,
    createdAt: stat.mtime.toISOString(),
  };
}

function listBackups() {
  const dir = getBackupDir();
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => BACKUP_NAME_RE.test(name))
    .map((name) => {
      const stat = fs.statSync(path.join(dir, name));
      return { filename: name, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.filename.localeCompare(a.filename));
}

// 校验文件名并返回绝对路径（防目录穿越）
function resolveBackupPath(filename) {
  if (typeof filename !== 'string' || !BACKUP_NAME_RE.test(filename)) return null;
  const dir = getBackupDir();
  if (!dir) return null;
  const fullPath = path.resolve(dir, filename);
  if (!fullPath.startsWith(path.resolve(dir) + path.sep)) return null;
  return fs.existsSync(fullPath) ? fullPath : null;
}

module.exports = { createBackup, listBackups, resolveBackupPath, MAX_BACKUPS };
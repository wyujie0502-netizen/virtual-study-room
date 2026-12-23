const { createClient } = require('@libsql/client');
const path = require('path');
const { randomCode, randomInviteToken } = require('./utils/codes');

// 数据库连接：优先使用 Turso 云端 URL，否则回退到本地 SQLite
const dbUrl = process.env.LIBSQL_URL || `file:${path.join(__dirname, 'studyroom.db')}`;
const client = createClient({
  url: dbUrl,
  authToken: process.env.LIBSQL_AUTH_TOKEN,
});

const isLocal = dbUrl.startsWith('file:');
let dbFilePath = null;
if (isLocal) {
  let p = dbUrl.slice('file:'.length);
  if (p.startsWith('///')) p = p.slice(2);
  else if (p.startsWith('//')) p = p.slice(2);
  dbFilePath = p;
}
console.log(`[数据库] 连接模式: ${isLocal ? '本地 SQLite' : 'Turso 云端'}`);
console.log(`[数据库] ${dbUrl}`);

// 房间对象对外输出前统一脱敏：永远不返回 password_hash / invite_token，只保留 has_password(0/1)
function toPublicRoom(room) {
  if (!room) return room;
  const pub = { ...room };
  pub.has_password = room.password_hash ? 1 : (room.has_password ? 1 : 0);
  delete pub.password_hash;
  delete pub.invite_token;
  return pub;
}

function toPublicUser(row) {
  if (!row) return row;
  return {
    id: row.id,
    nickname: row.nickname,
    friend_code: row.friend_code,
    is_admin: row.is_admin,
    created_at: row.created_at,
  };
}

// 统一按北京时间（UTC+8）划分「自然日」，避免跨时区/UTC 日期错位
const TZ_SHIFT = "'+8 hours'";

async function uniqueCode(existsFn) {
  for (let i = 0; i < 30; i++) {
    const code = randomCode(6);
    const rows = await existsFn(code);
    if (!rows) return code;
  }
  throw new Error('生成唯一编码失败');
}

// ==================== 数据库初始化（异步） ====================
async function initDB() {
  // 建表（使用 CREATE TABLE IF NOT EXISTS 保证幂等）
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nickname TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_admin INTEGER DEFAULT 0,
      friend_code TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      is_private INTEGER DEFAULT 0,
      password_hash TEXT,
      creator_id INTEGER NOT NULL,
      room_code TEXT,
      invite_token TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      archived_at DATETIME,
      FOREIGN KEY (creator_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS room_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      status TEXT DEFAULT 'resting',
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id),
      UNIQUE(room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      start_time DATETIME NOT NULL,
      end_time DATETIME,
      duration_seconds INTEGER DEFAULT 0,
      task_id INTEGER,
      task_title TEXT,
      subject TEXT,
      activity TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (room_id) REFERENCES rooms(id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id INTEGER PRIMARY KEY,
      weekly_goal_minutes INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      addressee_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      message TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(requester_id, addressee_id),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker_id INTEGER NOT NULL,
      blocked_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (blocker_id, blocked_id),
      FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS private_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      read_at DATETIME,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS room_invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL,
      inviter_id INTEGER NOT NULL,
      invitee_id INTEGER NOT NULL,
      message TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME,
      responded_at DATETIME,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      FOREIGN KEY (inviter_id) REFERENCES users(id),
      FOREIGN KEY (invitee_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      goal_type TEXT NOT NULL DEFAULT 'long_term',
      parent_id INTEGER,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      subject TEXT DEFAULT '',
      start_date TEXT,
      deadline TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      manual_progress INTEGER,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      goal_id INTEGER,
      title TEXT NOT NULL,
      subject TEXT DEFAULT '',
      estimated_minutes INTEGER DEFAULT 0,
      plan_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'todo',
      completed_at DATETIME,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // 兼容旧表：尝试添加新字段（忽略已存在的错误）
  const alterStatements = [
    'ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0',
    'ALTER TABLE users ADD COLUMN friend_code TEXT',
    'ALTER TABLE rooms ADD COLUMN password_hash TEXT',
    'ALTER TABLE rooms ADD COLUMN archived_at DATETIME',
    'ALTER TABLE rooms ADD COLUMN room_code TEXT',
    'ALTER TABLE rooms ADD COLUMN invite_token TEXT',
    'ALTER TABLE focus_sessions ADD COLUMN task_id INTEGER',
    'ALTER TABLE focus_sessions ADD COLUMN task_title TEXT',
    'ALTER TABLE focus_sessions ADD COLUMN subject TEXT',
    'ALTER TABLE focus_sessions ADD COLUMN activity TEXT',
  ];
  for (const sql of alterStatements) {
    try { await client.execute(sql); } catch (e) { /* 字段已存在，忽略 */ }
  }

  // 兼容旧数据：给缺少好友码 / 房间码 / 邀请令牌的行补齐
  const existingFriendCodes = new Set(
    (await client.execute('SELECT friend_code FROM users WHERE friend_code IS NOT NULL')).rows.map((r) => r.friend_code)
  );
  const missingUsers = await client.execute("SELECT id FROM users WHERE friend_code IS NULL OR friend_code = ''");
  for (const u of missingUsers.rows) {
    let code;
    do { code = randomCode(6); } while (existingFriendCodes.has(code));
    existingFriendCodes.add(code);
    await client.execute({ sql: 'UPDATE users SET friend_code = ? WHERE id = ?', args: [code, u.id] });
  }

  const existingRoomCodes = new Set(
    (await client.execute('SELECT room_code FROM rooms WHERE room_code IS NOT NULL')).rows.map((r) => r.room_code)
  );
  const existingTokens = new Set(
    (await client.execute('SELECT invite_token FROM rooms WHERE invite_token IS NOT NULL')).rows.map((r) => r.invite_token)
  );
  const roomsMissing = await client.execute(
    "SELECT id, room_code, invite_token FROM rooms WHERE room_code IS NULL OR room_code = '' OR invite_token IS NULL OR invite_token = ''"
  );
  for (const r of roomsMissing.rows) {
    let code = r.room_code;
    if (!code) {
      do { code = randomCode(6); } while (existingRoomCodes.has(code));
      existingRoomCodes.add(code);
    }
    let token = r.invite_token;
    if (!token) {
      do { token = randomInviteToken(); } while (existingTokens.has(token));
      existingTokens.add(token);
    }
    await client.execute({ sql: 'UPDATE rooms SET room_code = ?, invite_token = ? WHERE id = ?', args: [code, token, r.id] });
  }

  // 唯一索引（在补齐数据之后创建）
  await client.executeMultiple(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_friend_code ON users(friend_code);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_room_code ON rooms(room_code);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_invite_token ON rooms(invite_token);
    CREATE INDEX IF NOT EXISTS idx_private_messages_pair ON private_messages(sender_id, receiver_id, id);
    CREATE INDEX IF NOT EXISTS idx_room_invites_invitee ON room_invites(invitee_id, status);
    CREATE INDEX IF NOT EXISTS idx_plans_goals_user ON goals(user_id, goal_type);
    CREATE INDEX IF NOT EXISTS idx_plans_tasks_user_date ON tasks(user_id, plan_date);
  `);

  // 确保至少有一个管理员：如果没有任何管理员，提拔最早注册的用户
  const adminCount = await client.execute('SELECT COUNT(*) AS count FROM users WHERE is_admin = 1');
  if (adminCount.rows[0].count === 0) {
    const firstUser = await client.execute('SELECT id, nickname FROM users ORDER BY id ASC LIMIT 1');
    if (firstUser.rows[0]) {
      await client.execute({ sql: 'UPDATE users SET is_admin = 1 WHERE id = ?', args: [firstUser.rows[0].id] });
      console.log(`[数据库] 自动提拔最早用户为管理员: ${firstUser.rows[0].nickname} (ID:${firstUser.rows[0].id})`);
    }
  }

  console.log('[数据库] 初始化完成');
}

// 动态构造 UPDATE 语句的字段片段（只允许白名单字段，防止注入）
function buildSetClauses(fieldMap, data) {
  const clauses = [];
  const args = [];
  for (const [key, col] of Object.entries(fieldMap)) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      clauses.push(`${col} = ?`);
      args.push(data[key]);
    }
  }
  return { clauses, args };
}

// ==================== 查询方法封装（异步，逐条参数化执行） ====================
const stmts = {
  // ---- Users ----
  findUserByNickname: async (nickname) => {
    const r = await client.execute({ sql: 'SELECT * FROM users WHERE nickname = ?', args: [nickname] });
    return r.rows[0] || null;
  },
  findUserById: async (id) => {
    const r = await client.execute({
      sql: 'SELECT id, nickname, friend_code, is_admin, created_at FROM users WHERE id = ?',
      args: [id],
    });
    return r.rows[0] || null;
  },
  findUserByFriendCode: async (code) => {
    const r = await client.execute({
      sql: 'SELECT id, nickname, friend_code, is_admin, created_at FROM users WHERE friend_code = ?',
      args: [String(code || '').trim().toUpperCase()],
    });
    return r.rows[0] || null;
  },
  insertUser: async (nickname, password_hash, is_admin = 0) => {
    const friend_code = await uniqueCode(async (code) => {
      const r = await client.execute({ sql: 'SELECT 1 FROM users WHERE friend_code = ?', args: [code] });
      return r.rows.length > 0;
    });
    const r = await client.execute({
      sql: 'INSERT INTO users (nickname, password_hash, is_admin, friend_code) VALUES (?, ?, ?, ?)',
      args: [nickname, password_hash, is_admin, friend_code],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null, friend_code };
  },
  countUsers: async () => {
    const r = await client.execute('SELECT COUNT(*) AS count FROM users');
    return r.rows[0];
  },
  findAllUsers: async () => {
    const r = await client.execute('SELECT id, nickname, friend_code, is_admin, created_at FROM users ORDER BY created_at DESC');
    return r.rows;
  },

  // ---- Rooms ----
  // 注意：以下查询不返回 password_hash / invite_token（公开视图）；校验密码请用 findRoomById
  findRoomById: async (id) => {
    const r = await client.execute({
      sql: `
        SELECT r.id, r.name, r.is_private, r.password_hash, r.creator_id, r.created_at, r.room_code, r.invite_token,
          u.nickname AS creator_nickname,
          (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS member_count,
          CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS has_password
        FROM rooms r
        JOIN users u ON r.creator_id = u.id
        WHERE r.id = ? AND r.archived_at IS NULL
      `,
      args: [id],
    });
    return r.rows[0] || null;
  },
  findRoomByCode: async (code) => {
    const r = await client.execute({
      sql: `
        SELECT r.id, r.name, r.is_private, r.password_hash, r.creator_id, r.created_at, r.room_code, r.invite_token,
          u.nickname AS creator_nickname,
          (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS member_count,
          CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS has_password
        FROM rooms r
        JOIN users u ON r.creator_id = u.id
        WHERE r.room_code = ? AND r.archived_at IS NULL
      `,
      args: [String(code || '').trim().toUpperCase()],
    });
    return r.rows[0] || null;
  },
  findRoomByInviteToken: async (token) => {
    const r = await client.execute({
      sql: `
        SELECT r.id, r.name, r.is_private, r.password_hash, r.creator_id, r.created_at, r.room_code, r.invite_token,
          u.nickname AS creator_nickname,
          (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS member_count,
          CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS has_password
        FROM rooms r
        JOIN users u ON r.creator_id = u.id
        WHERE r.invite_token = ? AND r.archived_at IS NULL
      `,
      args: [token],
    });
    return r.rows[0] || null;
  },
  findPublicRooms: async () => {
    // 公开房间 + 有密码的私密房间（对所有人可见）
    const r = await client.execute(`
      SELECT r.id, r.name, r.is_private, r.creator_id, r.created_at, r.room_code, u.nickname AS creator_nickname,
        (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS member_count,
        CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS has_password
      FROM rooms r
      JOIN users u ON r.creator_id = u.id
      WHERE r.archived_at IS NULL
        AND (r.is_private = 0 OR (r.is_private = 1 AND r.password_hash IS NOT NULL AND r.password_hash != ''))
      ORDER BY r.created_at DESC
    `);
    return r.rows;
  },
  findRoomByCreator: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT r.id, r.name, r.is_private, r.creator_id, r.created_at, r.room_code, u.nickname AS creator_nickname,
          (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS member_count,
          CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS has_password
        FROM rooms r
        JOIN users u ON r.creator_id = u.id
        WHERE r.creator_id = ? AND r.is_private = 1 AND r.archived_at IS NULL
          AND (r.password_hash IS NULL OR r.password_hash = '')
        ORDER BY r.created_at DESC
      `,
      args: [userId],
    });
    return r.rows;
  },
  findAllRooms: async () => {
    const r = await client.execute(`
      SELECT r.id, r.name, r.is_private, r.creator_id, r.created_at, r.room_code, u.nickname AS creator_nickname,
        (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS member_count,
        CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS has_password
      FROM rooms r
      JOIN users u ON r.creator_id = u.id
      WHERE r.archived_at IS NULL
      ORDER BY r.created_at DESC
    `);
    return r.rows;
  },
  insertRoom: async (name, is_private, creator_id, password_hash = null) => {
    const room_code = await uniqueCode(async (code) => {
      const r = await client.execute({ sql: 'SELECT 1 FROM rooms WHERE room_code = ?', args: [code] });
      return r.rows.length > 0;
    });
    let invite_token;
    do {
      invite_token = randomInviteToken();
      const t = await client.execute({ sql: 'SELECT 1 FROM rooms WHERE invite_token = ?', args: [invite_token] });
      if (t.rows.length === 0) break;
    } while (true);
    const r = await client.execute({
      sql: 'INSERT INTO rooms (name, is_private, creator_id, password_hash, room_code, invite_token) VALUES (?, ?, ?, ?, ?, ?)',
      args: [name, is_private, creator_id, password_hash, room_code, invite_token],
    });
    return {
      lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null,
      room_code,
      invite_token,
    };
  },
  updateRoomCode: async (roomId, code) => {
    const r = await client.execute({ sql: 'UPDATE rooms SET room_code = ? WHERE id = ?', args: [code, roomId] });
    return { changes: r.rowsAffected };
  },
  updateRoomInviteToken: async (roomId, token) => {
    const r = await client.execute({ sql: 'UPDATE rooms SET invite_token = ? WHERE id = ?', args: [token, roomId] });
    return { changes: r.rowsAffected };
  },

  // ---- Room Members ----
  findRoomMember: async (roomId, userId) => {
    const r = await client.execute({
      sql: 'SELECT * FROM room_members WHERE room_id = ? AND user_id = ?',
      args: [roomId, userId],
    });
    return r.rows[0] || null;
  },
  findRoomMembers: async (roomId) => {
    const r = await client.execute({
      sql: `
        SELECT rm.*, u.nickname
        FROM room_members rm
        JOIN users u ON rm.user_id = u.id
        WHERE rm.room_id = ?
      `,
      args: [roomId],
    });
    return r.rows;
  },
  countRoomMembers: async (roomId) => {
    const r = await client.execute({
      sql: 'SELECT COUNT(*) AS count FROM room_members WHERE room_id = ?',
      args: [roomId],
    });
    return r.rows[0];
  },
  insertRoomMember: async (roomId, userId, status) => {
    const r = await client.execute({
      sql: 'INSERT INTO room_members (room_id, user_id, status) VALUES (?, ?, ?)',
      args: [roomId, userId, status],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  // 仅当房间人数 < maxMembers 时才插入（单条 SQL 内完成计数+插入，避免并发超员）
  insertRoomMemberIfSpace: async (roomId, userId, status, maxMembers = 8) => {
    const r = await client.execute({
      sql: `
        INSERT INTO room_members (room_id, user_id, status)
        SELECT ?, ?, ?
        WHERE (SELECT COUNT(*) FROM room_members WHERE room_id = ?) < ?
      `,
      args: [roomId, userId, status, roomId, maxMembers],
    });
    return { changes: r.rowsAffected, lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  deleteRoomMember: async (roomId, userId) => {
    const r = await client.execute({
      sql: 'DELETE FROM room_members WHERE room_id = ? AND user_id = ?',
      args: [roomId, userId],
    });
    return { changes: r.rowsAffected };
  },
  updateMemberStatus: async (status, roomId, userId) => {
    const r = await client.execute({
      sql: 'UPDATE room_members SET status = ? WHERE room_id = ? AND user_id = ?',
      args: [status, roomId, userId],
    });
    return { changes: r.rowsAffected };
  },
  findEarliestMemberExcept: async (roomId, excludeUserId) => {
    const r = await client.execute({
      sql: `
        SELECT rm.user_id, u.nickname
        FROM room_members rm
        JOIN users u ON rm.user_id = u.id
        WHERE rm.room_id = ? AND rm.user_id != ?
        ORDER BY rm.joined_at ASC
        LIMIT 1
      `,
      args: [roomId, excludeUserId],
    });
    return r.rows[0] || null;
  },
  updateRoomCreator: async (roomId, newCreatorId) => {
    const r = await client.execute({
      sql: 'UPDATE rooms SET creator_id = ? WHERE id = ?',
      args: [newCreatorId, roomId],
    });
    return { changes: r.rowsAffected };
  },
  // 归档房间（软删除）：房间从大厅/详情/加入接口消失，但保留房间行与 focus_sessions，
  // 这样个人专注历史、月历打卡和排行榜历史不会因为空房清理而丢失。
  archiveRoom: async (id) => {
    await client.batch([
      { sql: 'DELETE FROM chat_messages WHERE room_id = ?', args: [id] },
      { sql: 'DELETE FROM room_members WHERE room_id = ?', args: [id] },
      { sql: 'UPDATE room_invites SET status = ?, responded_at = CURRENT_TIMESTAMP WHERE room_id = ? AND status = ?', args: ['expired', id, 'pending'] },
      { sql: 'UPDATE rooms SET archived_at = CURRENT_TIMESTAMP WHERE id = ? AND archived_at IS NULL', args: [id] },
    ], 'write');
  },

  // ---- Focus Sessions ----
  insertFocusSession: async (userId, roomId, startTime, endTime, durationSeconds, taskId = null, taskTitle = null, subject = null, activity = null) => {
    const r = await client.execute({
      sql: `INSERT INTO focus_sessions
        (user_id, room_id, start_time, end_time, duration_seconds, task_id, task_title, subject, activity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [userId, roomId, startTime, endTime, durationSeconds, taskId, taskTitle, subject, activity],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  getUserFocusStats: async (userId) => {
    const r = await client.execute({
      sql: 'SELECT COALESCE(SUM(duration_seconds), 0) AS total_seconds FROM focus_sessions WHERE user_id = ?',
      args: [userId],
    });
    return r.rows[0] || { total_seconds: 0 };
  },
  getRoomFocusLeaderboard: async (roomId) => {
    const r = await client.execute({
      sql: `
        SELECT u.id AS user_id, u.nickname,
          COALESCE(SUM(fs.duration_seconds), 0) AS total_seconds
        FROM room_members rm
        JOIN users u ON rm.user_id = u.id
        LEFT JOIN focus_sessions fs ON fs.user_id = u.id AND fs.room_id = rm.room_id
        WHERE rm.room_id = ?
        GROUP BY u.id
        ORDER BY total_seconds DESC
      `,
      args: [roomId],
    });
    return r.rows;
  },
  getUserDailyFocus: async (userId, date) => {
    const r = await client.execute({
      sql: `
        SELECT COALESCE(SUM(duration_seconds), 0) AS total_seconds
        FROM focus_sessions
        WHERE user_id = ? AND date(start_time, ${TZ_SHIFT}) = ?
      `,
      args: [userId, date],
    });
    return r.rows[0] || { total_seconds: 0 };
  },
  getUserWeeklyFocus: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT date(start_time, ${TZ_SHIFT}) AS date, SUM(duration_seconds) AS total_seconds
        FROM focus_sessions
        WHERE user_id = ? AND date(start_time, ${TZ_SHIFT}) >= date('now', ${TZ_SHIFT}, '-6 days')
        GROUP BY date(start_time, ${TZ_SHIFT})
        ORDER BY date ASC
      `,
      args: [userId],
    });
    return r.rows;
  },
  getUserFocusDays: async (userId) => {
    const r = await client.execute({
      sql: `SELECT DISTINCT date(start_time, ${TZ_SHIFT}) AS date FROM focus_sessions WHERE user_id = ? ORDER BY date DESC`,
      args: [userId],
    });
    return r.rows;
  },
  getUserSessionCount: async (userId) => {
    const r = await client.execute({
      sql: 'SELECT COUNT(*) AS count FROM focus_sessions WHERE user_id = ?',
      args: [userId],
    });
    return r.rows[0] || { count: 0 };
  },
  getUserSessions: async (userId, limit = 20) => {
    const r = await client.execute({
      sql: `
        SELECT fs.*, r.name AS room_name
        FROM focus_sessions fs
        LEFT JOIN rooms r ON fs.room_id = r.id
        WHERE fs.user_id = ?
        ORDER BY fs.start_time DESC
        LIMIT ?
      `,
      args: [userId, limit],
    });
    return r.rows;
  },
  // 某月（YYYY-MM，北京时间口径）每天的总专注秒数：用于月历打卡
  getUserMonthlyFocus: async (userId, month) => {
    const r = await client.execute({
      sql: `
        SELECT date(start_time, ${TZ_SHIFT}) AS date, SUM(duration_seconds) AS total_seconds
        FROM focus_sessions
        WHERE user_id = ? AND date(start_time, ${TZ_SHIFT}) LIKE ?
        GROUP BY date(start_time, ${TZ_SHIFT})
        ORDER BY date ASC
      `,
      args: [userId, `${month}-%`],
    });
    return r.rows;
  },
  // 指定日期区间内按科目汇总专注时长（默认未分类）
  getUserSubjectFocus: async (userId, startDate, endDate) => {
    const r = await client.execute({
      sql: `
        SELECT COALESCE(NULLIF(subject, ''), '未分类') AS subject,
               SUM(duration_seconds) AS total_seconds
        FROM focus_sessions
        WHERE user_id = ?
          AND date(start_time, ${TZ_SHIFT}) >= ?
          AND date(start_time, ${TZ_SHIFT}) <= ?
        GROUP BY COALESCE(NULLIF(subject, ''), '未分类')
        ORDER BY total_seconds DESC
      `,
      args: [userId, startDate, endDate],
    });
    return r.rows;
  },
  // 每项任务已累计的专注时长：task_id -> total_seconds
  getUserTaskFocusSeconds: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT task_id, SUM(duration_seconds) AS total_seconds
        FROM focus_sessions
        WHERE user_id = ? AND task_id IS NOT NULL
        GROUP BY task_id
      `,
      args: [userId],
    });
    const map = {};
    for (const row of r.rows) map[row.task_id] = Number(row.total_seconds) || 0;
    return map;
  },

  // ---- User Settings ----
  getUserWeeklyGoal: async (userId) => {
    const r = await client.execute({
      sql: 'SELECT weekly_goal_minutes FROM user_settings WHERE user_id = ?',
      args: [userId],
    });
    return r.rows[0] || null;
  },
  setUserWeeklyGoal: async (userId, minutes) => {
    const r = await client.execute({
      sql: `
        INSERT INTO user_settings (user_id, weekly_goal_minutes) VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          weekly_goal_minutes = excluded.weekly_goal_minutes,
          updated_at = CURRENT_TIMESTAMP
      `,
      args: [userId, minutes],
    });
    return { changes: r.rowsAffected };
  },

  // ---- Chat Messages ----
  insertMessage: async (roomId, userId, content) => {
    const r = await client.execute({
      sql: 'INSERT INTO chat_messages (room_id, user_id, content) VALUES (?, ?, ?)',
      args: [roomId, userId, content],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  findRecentMessages: async (roomId) => {
    const r = await client.execute({
      sql: `
        SELECT cm.*, u.nickname
        FROM chat_messages cm
        JOIN users u ON cm.user_id = u.id
        WHERE cm.room_id = ?
        ORDER BY cm.created_at DESC
        LIMIT 100
      `,
      args: [roomId],
    });
    return r.rows;
  },

  // ---- Friends ----
  findFriendshipBetween: async (a, b) => {
    const r = await client.execute({
      sql: `SELECT * FROM friendships
            WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
            ORDER BY id DESC LIMIT 1`,
      args: [a, b, b, a],
    });
    return r.rows[0] || null;
  },
  findFriendshipById: async (id) => {
    const r = await client.execute({ sql: 'SELECT * FROM friendships WHERE id = ?', args: [id] });
    return r.rows[0] || null;
  },
  insertFriendRequest: async (requesterId, addresseeId, message = '') => {
    const r = await client.execute({
      sql: 'INSERT INTO friendships (requester_id, addressee_id, status, message) VALUES (?, ?, ?, ?)',
      args: [requesterId, addresseeId, 'pending', message],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  updateFriendRequest: async (id, requesterId, addresseeId, message = '') => {
    const r = await client.execute({
      sql: `UPDATE friendships SET requester_id = ?, addressee_id = ?, status = 'pending', message = ?,
            updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      args: [requesterId, addresseeId, message, id],
    });
    return { changes: r.rowsAffected };
  },
  updateFriendshipStatus: async (id, status) => {
    const r = await client.execute({
      sql: 'UPDATE friendships SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      args: [status, id],
    });
    return { changes: r.rowsAffected };
  },
  deleteFriendship: async (id) => {
    const r = await client.execute({ sql: 'DELETE FROM friendships WHERE id = ?', args: [id] });
    return { changes: r.rowsAffected };
  },
  deleteFriendshipBetween: async (a, b) => {
    const r = await client.execute({
      sql: `DELETE FROM friendships
            WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
      args: [a, b, b, a],
    });
    return { changes: r.rowsAffected };
  },
  findAcceptedFriends: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT f.id AS friendship_id, f.created_at AS friends_since,
          CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END AS friend_id,
          u.nickname, u.friend_code
        FROM friendships f
        JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
        WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
        ORDER BY u.nickname COLLATE NOCASE ASC
      `,
      args: [userId, userId, userId, userId],
    });
    return r.rows;
  },
  getAcceptedFriendIds: async (userId) => {
    const rows = await stmts.findAcceptedFriends(userId);
    return rows.map((r) => r.friend_id);
  },
  findPendingIncomingRequests: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT f.id, f.requester_id, f.addressee_id, f.message, f.created_at, f.updated_at,
          u.nickname AS requester_nickname, u.friend_code AS requester_friend_code
        FROM friendships f
        JOIN users u ON u.id = f.requester_id
        WHERE f.addressee_id = ? AND f.status = 'pending'
        ORDER BY f.updated_at DESC, f.id DESC
      `,
      args: [userId],
    });
    return r.rows;
  },
  findPendingOutgoingRequests: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT f.id, f.requester_id, f.addressee_id, f.message, f.created_at, f.updated_at,
          u.nickname AS addressee_nickname, u.friend_code AS addressee_friend_code
        FROM friendships f
        JOIN users u ON u.id = f.addressee_id
        WHERE f.requester_id = ? AND f.status = 'pending'
        ORDER BY f.updated_at DESC, f.id DESC
      `,
      args: [userId],
    });
    return r.rows;
  },

  // ---- Blocks ----
  isBlockedEitherWay: async (a, b) => {
    const r = await client.execute({
      sql: `SELECT 1 FROM user_blocks
            WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1`,
      args: [a, b, b, a],
    });
    return r.rows.length > 0;
  },
  isBlockedBy: async (blockerId, blockedId) => {
    const r = await client.execute({
      sql: 'SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ? LIMIT 1',
      args: [blockerId, blockedId],
    });
    return r.rows.length > 0;
  },
  insertBlock: async (blockerId, blockedId) => {
    const r = await client.execute({
      sql: 'INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)',
      args: [blockerId, blockedId],
    });
    return { changes: r.rowsAffected };
  },
  deleteBlock: async (blockerId, blockedId) => {
    const r = await client.execute({
      sql: 'DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?',
      args: [blockerId, blockedId],
    });
    return { changes: r.rowsAffected };
  },
  findBlockedUsers: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT b.blocked_id AS user_id, u.nickname, u.friend_code, b.created_at
        FROM user_blocks b
        JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = ?
        ORDER BY b.created_at DESC
      `,
      args: [userId],
    });
    return r.rows;
  },

  // ---- Private Messages (1v1) ----
  insertPrivateMessage: async (senderId, receiverId, content) => {
    const r = await client.execute({
      sql: 'INSERT INTO private_messages (sender_id, receiver_id, content) VALUES (?, ?, ?)',
      args: [senderId, receiverId, content],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  findPrivateMessageById: async (id) => {
    const r = await client.execute({
      sql: `SELECT pm.*, su.nickname AS sender_nickname, ru.nickname AS receiver_nickname
            FROM private_messages pm
            JOIN users su ON su.id = pm.sender_id
            JOIN users ru ON ru.id = pm.receiver_id
            WHERE pm.id = ?`,
      args: [id],
    });
    return r.rows[0] || null;
  },
  findConversationMessages: async (userId, friendId, limit = 100) => {
    const r = await client.execute({
      sql: `
        SELECT pm.*, su.nickname AS sender_nickname
        FROM private_messages pm
        JOIN users su ON su.id = pm.sender_id
        WHERE (pm.sender_id = ? AND pm.receiver_id = ?)
           OR (pm.sender_id = ? AND pm.receiver_id = ?)
        ORDER BY pm.id DESC
        LIMIT ?
      `,
      args: [userId, friendId, friendId, userId, limit],
    });
    return r.rows.reverse();
  },
  markConversationRead: async (userId, friendId) => {
    const r = await client.execute({
      sql: 'UPDATE private_messages SET read_at = CURRENT_TIMESTAMP WHERE receiver_id = ? AND sender_id = ? AND read_at IS NULL',
      args: [userId, friendId],
    });
    return { changes: r.rowsAffected };
  },
  findLatestPrivateMessage: async (userId, friendId) => {
    const r = await client.execute({
      sql: `
        SELECT * FROM private_messages
        WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
        ORDER BY id DESC LIMIT 1
      `,
      args: [userId, friendId, friendId, userId],
    });
    return r.rows[0] || null;
  },
  countUnreadFromFriend: async (userId, friendId) => {
    const r = await client.execute({
      sql: 'SELECT COUNT(*) AS count FROM private_messages WHERE receiver_id = ? AND sender_id = ? AND read_at IS NULL',
      args: [userId, friendId],
    });
    return r.rows[0] ? Number(r.rows[0].count) : 0;
  },
  countAllUnreadPrivate: async (userId) => {
    const r = await client.execute({
      sql: 'SELECT COUNT(*) AS count FROM private_messages WHERE receiver_id = ? AND read_at IS NULL',
      args: [userId],
    });
    return r.rows[0] ? Number(r.rows[0].count) : 0;
  },

  // ---- Room Invites ----
  insertRoomInvite: async (roomId, inviterId, inviteeId, message = '') => {
    const r = await client.execute({
      sql: `INSERT INTO room_invites (room_id, inviter_id, invitee_id, message, status, expires_at)
            VALUES (?, ?, ?, ?, 'pending', datetime('now', '+7 days'))`,
      args: [roomId, inviterId, inviteeId, message],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  findRoomInviteById: async (id) => {
    const r = await client.execute({
      sql: `
        SELECT ri.*,
          r.name AS room_name, r.room_code, r.is_private, r.creator_id AS room_creator_id,
          CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS room_has_password,
          r.archived_at AS room_archived_at,
          (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS room_member_count,
          iu.nickname AS inviter_nickname,
          vu.nickname AS invitee_nickname,
          CASE WHEN ri.status = 'pending' AND ri.expires_at IS NOT NULL AND ri.expires_at <= CURRENT_TIMESTAMP
               THEN 'expired' ELSE ri.status END AS effective_status
        FROM room_invites ri
        JOIN rooms r ON r.id = ri.room_id
        JOIN users iu ON iu.id = ri.inviter_id
        JOIN users vu ON vu.id = ri.invitee_id
        WHERE ri.id = ?
      `,
      args: [id],
    });
    return r.rows[0] || null;
  },
  findPendingInviteForRoomInvitee: async (roomId, inviteeId) => {
    const r = await client.execute({
      sql: `SELECT * FROM room_invites
            WHERE room_id = ? AND invitee_id = ? AND status = 'pending'
              AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
            ORDER BY id DESC LIMIT 1`,
      args: [roomId, inviteeId],
    });
    return r.rows[0] || null;
  },
  findRoomInvitesForUser: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT ri.*,
          r.name AS room_name, r.room_code, r.is_private, r.creator_id AS room_creator_id,
          CASE WHEN r.password_hash IS NOT NULL AND r.password_hash != '' THEN 1 ELSE 0 END AS room_has_password,
          (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) AS room_member_count,
          iu.nickname AS inviter_nickname,
          vu.nickname AS invitee_nickname,
          CASE WHEN ri.status = 'pending' AND ri.expires_at IS NOT NULL AND ri.expires_at <= CURRENT_TIMESTAMP
               THEN 'expired' ELSE ri.status END AS effective_status
        FROM room_invites ri
        JOIN rooms r ON r.id = ri.room_id
        JOIN users iu ON iu.id = ri.inviter_id
        JOIN users vu ON vu.id = ri.invitee_id
        WHERE ri.invitee_id = ? AND r.archived_at IS NULL
        ORDER BY CASE WHEN ri.status = 'pending' AND (ri.expires_at IS NULL OR ri.expires_at > CURRENT_TIMESTAMP) THEN 0 ELSE 1 END,
                 ri.id DESC
        LIMIT 50
      `,
      args: [userId],
    });
    return r.rows;
  },
  findSentPendingInvitesForUser: async (userId) => {
    const r = await client.execute({
      sql: `
        SELECT ri.*, r.name AS room_name, r.room_code, vu.nickname AS invitee_nickname
        FROM room_invites ri
        JOIN rooms r ON r.id = ri.room_id
        JOIN users vu ON vu.id = ri.invitee_id
        WHERE ri.inviter_id = ? AND ri.status = 'pending'
          AND (ri.expires_at IS NULL OR ri.expires_at > CURRENT_TIMESTAMP)
        ORDER BY ri.id DESC
      `,
      args: [userId],
    });
    return r.rows;
  },
  countPendingRoomInvites: async (userId) => {
    const r = await client.execute({
      sql: `SELECT COUNT(*) AS count FROM room_invites
            WHERE invitee_id = ? AND status = 'pending'
              AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`,
      args: [userId],
    });
    return r.rows[0] ? Number(r.rows[0].count) : 0;
  },
  updateRoomInviteStatus: async (id, status) => {
    const r = await client.execute({
      sql: 'UPDATE room_invites SET status = ?, responded_at = CURRENT_TIMESTAMP WHERE id = ?',
      args: [status, id],
    });
    return { changes: r.rowsAffected };
  },

  // ---- Plans: Goals ----
  findGoals: async (userId) => {
    const r = await client.execute({
      sql: `SELECT * FROM goals WHERE user_id = ?
            ORDER BY CASE WHEN status = 'active' THEN 0 WHEN status = 'completed' THEN 1 ELSE 2 END,
                     CASE WHEN goal_type = 'long_term' THEN 0 ELSE 1 END,
                     sort_order ASC, id ASC`,
      args: [userId],
    });
    return r.rows;
  },
  findGoalById: async (id, userId) => {
    const r = await client.execute({
      sql: 'SELECT * FROM goals WHERE id = ? AND user_id = ?',
      args: [id, userId],
    });
    return r.rows[0] || null;
  },
  insertGoal: async (userId, data) => {
    const r = await client.execute({
      sql: `INSERT INTO goals
        (user_id, goal_type, parent_id, title, description, subject, start_date, deadline, status, manual_progress, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        userId,
        data.goal_type || 'long_term',
        data.parent_id ?? null,
        data.title,
        data.description || '',
        data.subject || '',
        data.start_date || null,
        data.deadline || null,
        data.status || 'active',
        data.manual_progress ?? null,
        data.sort_order || 0,
      ],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  updateGoal: async (id, userId, data) => {
    const fieldMap = {
      goal_type: 'goal_type',
      parent_id: 'parent_id',
      title: 'title',
      description: 'description',
      subject: 'subject',
      start_date: 'start_date',
      deadline: 'deadline',
      status: 'status',
      manual_progress: 'manual_progress',
      sort_order: 'sort_order',
    };
    const { clauses, args } = buildSetClauses(fieldMap, data);
    if (clauses.length === 0) return { changes: 0 };
    clauses.push('updated_at = CURRENT_TIMESTAMP');
    const r = await client.execute({
      sql: `UPDATE goals SET ${clauses.join(', ')} WHERE id = ? AND user_id = ?`,
      args: [...args, id, userId],
    });
    return { changes: r.rowsAffected };
  },
  deleteGoal: async (id, userId) => {
    await client.batch([
      { sql: 'UPDATE goals SET parent_id = NULL WHERE user_id = ? AND parent_id = ?', args: [userId, id] },
      { sql: 'UPDATE tasks SET goal_id = NULL WHERE user_id = ? AND goal_id = ?', args: [userId, id] },
      { sql: 'DELETE FROM goals WHERE id = ? AND user_id = ?', args: [id, userId] },
    ], 'write');
  },

  // ---- Plans: Tasks ----
  findTasks: async (userId) => {
    const r = await client.execute({
      sql: `SELECT * FROM tasks WHERE user_id = ?
            ORDER BY plan_date ASC,
                     CASE WHEN status = 'done' THEN 1 ELSE 0 END,
                     sort_order ASC, id ASC`,
      args: [userId],
    });
    return r.rows;
  },
  findTaskById: async (id, userId) => {
    const r = await client.execute({
      sql: 'SELECT * FROM tasks WHERE id = ? AND user_id = ?',
      args: [id, userId],
    });
    return r.rows[0] || null;
  },
  insertTask: async (userId, data) => {
    const r = await client.execute({
      sql: `INSERT INTO tasks
        (user_id, goal_id, title, subject, estimated_minutes, plan_date, status, completed_at, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        userId,
        data.goal_id ?? null,
        data.title,
        data.subject || '',
        data.estimated_minutes ?? 0,
        data.plan_date,
        data.status || 'todo',
        data.status === 'done' ? new Date().toISOString() : null,
        data.sort_order || 0,
      ],
    });
    return { lastInsertRowid: r.lastInsertRowid ? Number(r.lastInsertRowid) : null };
  },
  updateTask: async (id, userId, data) => {
    const fieldMap = {
      goal_id: 'goal_id',
      title: 'title',
      subject: 'subject',
      estimated_minutes: 'estimated_minutes',
      plan_date: 'plan_date',
      status: 'status',
      sort_order: 'sort_order',
    };
    const { clauses, args } = buildSetClauses(fieldMap, data);
    if (clauses.length === 0) return { changes: 0 };
    if (Object.prototype.hasOwnProperty.call(data, 'status')) {
      clauses.push('completed_at = ?');
      args.push(data.status === 'done' ? new Date().toISOString() : null);
    }
    clauses.push('updated_at = CURRENT_TIMESTAMP');
    const r = await client.execute({
      sql: `UPDATE tasks SET ${clauses.join(', ')} WHERE id = ? AND user_id = ?`,
      args: [...args, id, userId],
    });
    return { changes: r.rowsAffected };
  },
  deleteTask: async (id, userId) => {
    const r = await client.execute({ sql: 'DELETE FROM tasks WHERE id = ? AND user_id = ?', args: [id, userId] });
    return { changes: r.rowsAffected };
  },
  rolloverTasks: async (userId, fromDate, toDate) => {
    const r = await client.execute({
      sql: `UPDATE tasks SET plan_date = ?, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ? AND plan_date = ? AND status != 'done'`,
      args: [toDate, userId, fromDate],
    });
    return { changes: r.rowsAffected };
  },
};

async function closeDB() {
  try {
    await client.close();
  } catch (e) {
    // 关闭失败不阻塞进程退出
  }
}

module.exports = { initDB, stmts, client, toPublicRoom, toPublicUser, closeDB, isLocalDb: isLocal, dbFilePath };
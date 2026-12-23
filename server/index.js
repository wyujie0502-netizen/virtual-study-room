const express = require('express');
const helmet = require('helmet');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3001;
const clientDist = path.join(__dirname, '..', 'client', 'dist');
const hasFrontend = fs.existsSync(clientDist);

// ==================== 启动前安全校验 ====================
const DEFAULT_JWT_SECRET = 'virtual-study-room-secret-key-2024';
const PLACEHOLDER_JWT_SECRET = 'change-me-in-production';
const envJwtSecret = process.env.JWT_SECRET || '';
if (process.env.NODE_ENV === 'production') {
  if (!envJwtSecret || envJwtSecret === PLACEHOLDER_JWT_SECRET || envJwtSecret === DEFAULT_JWT_SECRET || envJwtSecret.length < 16) {
    console.error('[安全] 生产环境必须设置 JWT_SECRET，且长度至少 16 位、不能使用默认占位值。');
    console.error('       生成示例：openssl rand -hex 32（写入 .env 的 JWT_SECRET=...）');
    process.exit(1);
  }
} else if (!envJwtSecret) {
  console.warn('[安全] 未设置 JWT_SECRET，正在使用开发默认密钥（仅限本地开发，生产环境会拒绝启动）');
}

function parseCorsOrigin() {
  const raw = (process.env.CORS_ORIGIN || '').trim();
  if (!raw) return hasFrontend ? true : ['http://localhost:5173'];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}
const corsOrigin = parseCorsOrigin();

async function main() {
  // 初始化数据库（异步）；失败则直接退出，交给容器/进程管理器重启并暴露问题
  let closeDB = () => {};
  try {
    const dbModule = require('./db');
    await dbModule.initDB();
    closeDB = dbModule.closeDB || closeDB;
    console.log('[启动] 数据库初始化成功');
  } catch (e) {
    console.error('[启动] 数据库初始化失败:', e.message);
    process.exit(1);
  }

  const { setupSocketHandlers } = require('./socket/handlers');
  const authRoutes = require('./routes/auth');
  const roomRoutes = require('./routes/rooms');
  const statsRoutes = require('./routes/stats');
  const adminRoutes = require('./routes/admin');
  const friendsRoutes = require('./routes/friends');
  const invitesRoutes = require('./routes/invites');
  const plansRoutes = require('./routes/plans');

  const app = express();
  const server = http.createServer(app);

  // 反向代理（Caddy/Nginx）后需要设置 TRUST_PROXY=1 才能拿到真实客户端 IP（限流用）
  if (process.env.TRUST_PROXY && !['0', 'false', 'off', ''].includes(String(process.env.TRUST_PROXY).toLowerCase())) {
    const v = String(process.env.TRUST_PROXY).toLowerCase();
    app.set('trust proxy', v === 'true' ? 1 : (Number(v) || v));
  }

  app.disable('x-powered-by');
  // 关闭默认 CSP（会阻止内联样式/HTTP 访问）；其余安全响应头由 helmet 提供
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }));
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  // API 路由
  app.use('/api/auth', authRoutes);
  app.use('/api/rooms', roomRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/friends', friendsRoutes);
  app.use('/api/invites', invitesRoutes);
  app.use('/api/plans', plansRoutes);
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', db: true, timestamp: new Date().toISOString() });
  });
  app.use('/api', (req, res) => {
    res.status(404).json({ error: '接口不存在' });
  });

  // 前端静态文件
  if (hasFrontend) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // 统一错误处理（JSON 解析失败 / 请求体过大等）
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: '请求内容过大' });
    }
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
      return res.status(400).json({ error: '请求格式错误' });
    }
    console.error('[请求错误]', err);
    res.status(500).json({ error: '服务器内部错误' });
  });

  // Socket.io
  // 断线检测：Socket.IO 协议层心跳（Engine.IO ping/pong，由服务端发起，不受浏览器后台标签页定时器节流影响）
  // pingInterval=5s + pingTimeout=5s → 断网/关页后 5~10 秒内判定离线并触发 disconnect
  const io = new Server(server, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST'], credentials: true },
    pingInterval: 5000,
    pingTimeout: 5000,
  });

  setupSocketHandlers(io);
  app.set('io', io); // 供 HTTP 路由广播大厅刷新事件（rooms:changed）

  // 启动
  server.listen(PORT, '0.0.0.0', () => {
    console.log('=======================================');
    console.log('  📚 虚拟自习室 已启动');
    console.log(`  端口: ${PORT}`);
    console.log('  数据库: OK');
    console.log(`  前端: ${hasFrontend ? '已就绪' : '未构建'}`);
    console.log('=======================================');
  });

  // 优雅退出：Docker stop / systemd 默认发送 SIGTERM
  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n收到 ${signal}，正在关闭服务...`);
    const forceTimer = setTimeout(() => {
      console.error('关闭超时，强制退出');
      process.exit(0);
    }, 5000);
    if (forceTimer.unref) forceTimer.unref();

    const finish = () => {
      Promise.resolve()
        .then(() => closeDB())
        .catch((e) => console.error('[关闭] 关闭数据库失败:', e.message))
        .finally(() => {
          clearTimeout(forceTimer);
          process.exit(0);
        });
    };

    // io.close 会断开所有 Socket 并关闭底层 HTTP 服务
    try {
      io.close(finish);
    } catch (e) {
      finish();
    }
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[启动] 致命错误:', err);
  process.exit(1);
});
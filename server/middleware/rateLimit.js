// 轻量内存限流中间件（单进程足够小圈子使用；多实例部署时需换成共享存储）
// 固定窗口计数：同一 key 在 windowMs 内超过 max 次请求则返回 429。
function createRateLimiter({ windowMs, max, message, keyGenerator }) {
  const hits = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, rec] of hits) {
      if (rec.resetAt <= now) hits.delete(key);
    }
  }, Math.min(windowMs, 60 * 1000));
  if (cleanup.unref) cleanup.unref();

  return function rateLimiter(req, res, next) {
    const now = Date.now();
    const key = keyGenerator ? keyGenerator(req) : (req.ip || req.socket?.remoteAddress || 'unknown');
    let rec = hits.get(key);
    if (!rec || rec.resetAt <= now) {
      rec = { count: 0, resetAt: now + windowMs };
      hits.set(key, rec);
    }
    rec.count += 1;

    if (rec.count > max) {
      const retryAfter = Math.max(1, Math.ceil((rec.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ error: message || '操作过于频繁，请稍后再试' });
    }
    next();
  };
}

module.exports = { createRateLimiter };
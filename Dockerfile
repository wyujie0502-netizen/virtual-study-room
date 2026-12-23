# ====== 阶段 1：构建前端 ======
FROM node:22-alpine AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ====== 阶段 2：安装后端生产依赖 ======
FROM node:22-alpine AS server-deps
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev

# ====== 阶段 3：运行时镜像 ======
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=3001
WORKDIR /app

# 后端代码与依赖（只复制运行必需文件）
COPY --from=server-deps /app/server/node_modules ./server/node_modules
COPY server/package.json ./server/package.json
COPY server/index.js server/db.js server/backup.js ./server/
COPY server/middleware ./server/middleware
COPY server/routes ./server/routes
COPY server/socket ./server/socket
COPY server/utils ./server/utils
COPY server/scripts ./server/scripts

# 前端构建产物（server/index.js 会从 ../client/dist 提供静态文件）
COPY --from=client-build /app/client/dist ./client/dist

# 数据目录（SQLite 与备份文件都在这里，docker-compose 中挂载卷持久化）
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3001
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server/index.js"]
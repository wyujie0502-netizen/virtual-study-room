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

# 后端代码与依赖
COPY --from=server-deps /app/server/node_modules ./server/node_modules
COPY server/ ./server/
# 前端构建产物（server/index.js 会从 ../client/dist 提供静态文件）
COPY --from=client-build /app/client/dist ./client/dist

# 数据目录（默认 SQLite 文件放在这里，docker-compose 中挂载卷持久化）
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3001
VOLUME ["/app/data"]

CMD ["node", "server/index.js"]
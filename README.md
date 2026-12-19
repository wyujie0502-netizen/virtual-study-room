# 📚 虚拟自习室 / 专注空间

线上陪伴式专注学习平台 — 支持多人在线自习、**每人独立的番茄钟 / 正计时 / 倒计时**、个人勿扰模式、实时状态同步、学习统计（月历打卡 / 周目标 / 周报导出）与房间排行榜。

基于《虚拟自习室》软件需求文档 V2.0 完成的全栈项目，并在 v3 按「自习室是氛围陪伴，不是统一上课」的理念改造为个人独立计时模式。

---

## 🚀 快速启动

### 环境要求

- **Node.js** >= 18.x（开发环境实测 Node 22）
- **npm** >= 9.x

### 方式一：一键启动（Windows，构建前端 + 启动在 3001 端口）

双击根目录 `启动自习室.bat`（或 `start.bat`）：自动安装依赖、构建前端、启动 `server/index.js` 并打开 `http://localhost:3001`。

### 方式二：开发模式（前后端分离热更新）

```bash
cd virtual-study-room
npm install                 # 安装根目录 concurrently
cd server && npm install && cd ../client && npm install && cd ..
npm run dev                 # 后端 3001 + 前端 Vite 5173
```

浏览器打开 **http://localhost:5173**。

也可以分别启动：

```bash
cd server && npm run dev    # 后端 http://localhost:3001
cd client && npm run dev    # 前端 http://localhost:5173（/api 与 /socket.io 由 Vite 代理到 3001）
```

### 方式三：Docker 部署（Linux 推荐）

```bash
cd virtual-study-room
cp .env.example .env        # 必填 JWT_SECRET；建议同时设置 REGISTER_CODE 邀请码
docker compose up -d --build
```

浏览器打开 **http://localhost:3001**。SQLite 数据保存在 `studyroom-data` 卷中（容器内 `/app/data/studyroom.db`），备份文件在 `/app/data/backups`，重建容器不丢数据。

> 云服务器完整部署步骤（安装 Docker、防火墙、HTTPS/Caddy、备份恢复）见 [`docs/deploy-linux.md`](docs/deploy-linux.md)。

`.env` 支持的环境变量：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | 宿主机映射端口 | `3001` |
| `JWT_SECRET` | **必填**，JWT 签名密钥（生产环境 ≥16 位，不能使用占位值，否则拒绝启动） | 无 |
| `REGISTER_CODE` | 注册邀请码；设置后注册必须填写正确邀请码（留空则开放注册） | 空 |
| `TRUST_PROXY` | 放在 Caddy/Nginx 后设为 `1`，限流才能拿到真实客户端 IP；直接 IP:端口访问保持 `0` | `0` |
| `CORS_ORIGIN` | 可选，允许跨域的源（逗号分隔）；同源部署不需要 | 空 |
| `LIBSQL_URL` | 数据库地址，默认容器内 SQLite；也可填 Turso `libsql://...` | `file:/app/data/studyroom.db` |
| `LIBSQL_AUTH_TOKEN` | Turso Token（使用 Turso 时填写） | 空 |

---

## 📂 项目结构

```
virtual-study-room/
├── package.json                 # 根配置（concurrently 一键开发）
├── README.md
├── Dockerfile                   # 多阶段构建：前端构建 → 后端依赖 → 运行时镜像（非 root + HEALTHCHECK）
├── .dockerignore                # 排除 node_modules / dist / .env / 本地数据库，避免污染 Linux 镜像
├── docker-compose.yml           # 单服务 + 数据卷持久化 + 日志轮转 + 优雅停机
├── .env.example                 # docker compose 环境变量示例
├── docs/deploy-linux.md         # Linux 云服务器部署 / 备份恢复 / HTTPS 指南
├── start.bat / 启动自习室.bat    # Windows 一键启动脚本
├── server/                      # 后端服务
│   ├── package.json
│   ├── index.js                 # 入口：Express + Socket.io + helmet + 限流 + SIGTERM 优雅退出
│   ├── db.js                    # @libsql/client 封装 + 房间脱敏 toPublicRoom + 北京时间口径 + 归档房间
│   ├── backup.js                # SQLite 在线备份（VACUUM INTO，保留最近 7 份）
│   ├── scripts/backup.js        # 命令行备份：node server/scripts/backup.js
│   ├── .env.example             # 本地运行环境变量示例
│   ├── middleware/auth.js       # JWT 认证中间件（HTTP + Socket）
│   ├── middleware/rateLimit.js  # 轻量内存限流（登录 / 注册）
│   ├── routes/
│   │   ├── auth.js              # 注册 / 登录 / 获取当前用户
│   │   ├── rooms.js             # 房间 CRUD / 加入 / 离开（含大厅 rooms:changed 广播）
│   │   ├── stats.js             # 统计仪表盘 / 月历打卡 / 周目标 / 最近记录 / 排行榜
│   │   └── admin.js             # 管理员：用户列表 / 强制关闭房间
│   ├── socket/handlers.js       # 个人计时器 / 房间成员 / 聊天 / 断线重连 事件处理
│   └── test/smoke.test.js       # 无框架回归测试（自动起临时服务 + 临时 SQLite）
└── client/                      # 前端应用（React 18 + Vite 6 + Tailwind 3）
    ├── package.json
    ├── vite.config.js           # Vite 配置（含 API / Socket.IO 代理）
    └── src/
        ├── main.jsx / App.jsx   # 入口与路由守卫
        ├── context/
        │   ├── AuthContext.jsx  # 登录态
        │   └── SocketContext.jsx # Socket 连接（自动重连，无应用层心跳）
        ├── services/api.js      # Axios 实例（自动附带 Token）
        ├── utils/sounds.js      # 白噪音播放器（Web Audio API）
        ├── pages/
        │   ├── LoginPage.jsx / RegisterPage.jsx
        │   ├── HomePage.jsx     # 个人主页：概览、本周柱状图、周目标、月历打卡、周报 PNG、最近记录
        │   ├── LobbyPage.jsx    # 大厅：实时刷新、密码房加入、复制邀请链接、管理面板
        │   └── RoomPage.jsx     # 自习房间：个人计时器、勿扰模式、聊天、成员、排行榜
        └── components/
            ├── Timer.jsx        # 「我的计时器」：番茄钟 / 正计时 / 倒计时 + 暂停 / 继续 / 取消
            ├── ChatBox.jsx      # 聊天框（勿扰折叠：勿扰中 · 有新消息 N 条，点击查看）
            ├── MemberList.jsx   # 成员列表（头像 + 状态徽标，不显示别人倒计时）
            ├── Leaderboard.jsx  # 房间排行榜
            └── WhiteNoise.jsx   # 白噪音面板
```

---

## ✨ 功能清单

| 模块 | 功能 | 状态 |
|------|------|------|
| 用户 | 昵称 + 密码注册 / 登录，JWT 鉴权；首个注册用户自动成为管理员 | ✅ |
| 房间 | 公开 / 私密 / 密码房间；人数上限 8 人；创建者或管理员可删除；空房自动删除 | ✅ |
| 房间 | 密码房从直链 / 刷新进入时弹出密码输入框，验证后进入 | ✅ v3 |
| 房间 | 大厅实时刷新（Socket `rooms:changed` 推送 + 30 秒轮询兜底）；房间卡片一键复制邀请链接 | ✅ v3 |
| 个人计时 | **每人一套独立计时器**：番茄钟（专注 5–60 分钟 / 休息 1–30 分钟）、倒计时（1–120 分钟）、正计时 | ✅ v3 |
| 个人计时 | 暂停 / 继续（暂停期间不计时、不累计专注时长）；正计时可手动结束，其余可取消 | ✅ v3 |
| 个人计时 | 状态只由自己的计时器决定（专注中 / 休息中 / 离线），不做手动切换；别人只看到状态徽标，看不到你的倒计时 | ✅ v3 |
| 个人计时 | 断线自动冻结个人计时器，重连 / 刷新回到房间后自动继续（离线期间不计时） | ✅ v3 |
| 个人计时 | 离开房间 / 取消计时自动结算本次专注（≥10 秒落库到 `focus_sessions`） | ✅ |
| 勿扰模式 | 个人本地开关（`localStorage` 持久化，可随时开关）：开启后聊天区收起为「勿扰中 · 有新消息 N 条，点击查看」，不显示内容、不自动滚动、不弹提醒；点击展开可看全部消息、可再收起；只静音聊天，自己计时器到点提醒照常 | ✅ v3 |
| 聊天 | 文字消息（最多 500 字）；**不再按专注期禁言**，是否被打扰由个人勿扰模式决定 | ✅ v3 |
| 统计 | 累计 / 今日 / 连续天数 / 学习次数；本周柱状图；最近记录；全部按北京时间（UTC+8）自然日划分 | ✅ |
| 统计 | 月历打卡热力图（可切换月份）；周目标设置与进度；周报一键导出 PNG 图片 | ✅ v3 |
| 排行榜 | 房间当前成员累计专注时长排行，每 10 秒刷新（离开房间即从房间榜消失，个人历史保留） | ✅ |
| 成员 | 离开房间真正删除 `room_members` 记录（修复幽灵成员占名额）；房主离开自动转让给最早加入的成员 | ✅ v3 |
| 白噪音 | 雨声 / 森林 / 咖啡厅三种，Web Audio API 本地合成、仅本地播放、可调音量、退出房间自动停止 | ✅ |
| 部署 | Dockerfile（多阶段、非 root、HEALTHCHECK）+ docker-compose.yml + `.dockerignore` + `.env.example`，数据卷持久化 SQLite | ✅ |
| 数据安全 | 空房自动清理改为**归档软删除**（`rooms.archived_at`），保留 `focus_sessions`，个人累计时长 / 月历 / 最近记录不丢失 | ✅ v3.1 |
| 注册与安全 | 可选注册邀请码 `REGISTER_CODE`；登录 / 注册内存限流；helmet 安全响应头；JSON 请求体上限 100kb；生产环境弱/默认 `JWT_SECRET` 拒绝启动；密码最少 6 位 | ✅ v3.1 |
| 数据备份 | 管理员在「管理面板」一键备份 / 列表 / 下载；也可 `node server/scripts/backup.js` 定时备份；自动保留最近 7 份 | ✅ v3.1 |
| 测试 | `server/test/smoke.test.js`（HTTP + Socket.IO 共 57 项断言） | ✅ v3.1 |

---

## 🔧 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 18 + React Router 6 + Tailwind CSS 3 + Vite 6 |
| 后端 | Node.js + Express 4 + Socket.IO 4 |
| 数据库 | SQLite（@libsql/client，本地 `file:` / Turso 云端 / Docker 卷） |
| 认证 | JWT（jsonwebtoken）+ bcryptjs |
| 实时通信 | Socket.IO（WebSocket 优先、自动降级 polling；协议层 ping/pong 心跳） |
| 部署 | Docker 多阶段构建 + docker compose |
| 白噪音 | Web Audio API（实时合成，无外部音频文件） |

---

## 📝 设计说明

### 个人独立计时器（v3 核心改造）

- 服务端用 `userTimers: Map<userId, timer>` 为每个在线用户维护独立计时器状态：`idle / focusing / resting / paused`（`pausedPhase` 记住暂停前是专注还是休息，`pausedReason` 区分手动暂停 `user` 与断线暂停 `offline`）
- 每个 socket 连接时加入自己的房间 `user:${userId}`，计时相关事件（`timer:started / timer:tick / timer:phaseChange / timer:cancelled`）只发给本人及其多标签页，**不会广播给同房间其他人**
- 同房间其他人只会通过 `member:status` / `members:update` 看到你的状态徽标变化：`focusing`（专注中）、`resting`（休息中 / 暂停）、`offline`（离线）
- 番茄钟专注到 0 自动转个人休息阶段并结算本次专注；休息到 0 回到 `idle`；倒计时到 0 回到 `idle` 并结算；正计时需手动「结束计时」
- 暂停：冻结剩余时间 / 已用时间并暂停累计专注时长；继续：恢复计时并从当前时间重新累计（暂停期间不计入）
- 断线（最后一个连接断开）：个人计时器置为 `paused`（`pausedReason = 'offline'`）；重连 / 刷新走 `room:join` 或 `room:reconnect` 时自动恢复原有阶段与剩余时间，离线期间不计时
- 离开房间、取消计时、结束计时、房间被删：清理个人计时器并结算 `focus_sessions`（≥10 秒才落库）

> 说明：计时器状态保存在单进程内存中，当前部署形态（单 Node 进程 / 单容器）完全够用；如果未来要多实例水平扩展，需要把 `userTimers`、`userSockets`、`userRooms` 迁移到 Redis 等共享存储。

### 勿扰模式（v3 新增，个人本地开关）

- 开关保存在 `localStorage` 的 `vsr_dnd` 键中，换房间仍保留；随时可开可关
- 开启后（默认收起状态）：聊天区不渲染消息列表、不自动滚动、不弹任何提示；有新消息时显示「勿扰中 · 有新消息 N 条，点击查看」
- 点击「查看消息」展开完整聊天记录并可继续发消息；顶部可点「勿扰中 · 收起」再收起
- 勿扰只是本地静音聊天，不改变服务端消息广播，也不影响你自己的计时器到点提醒
- 服务端不再在专注期禁言：任何阶段都可以发送聊天消息，是否被打扰完全由每个人自己决定

### 断线与重连机制

- 断线检测使用 Socket.IO 协议层心跳（Engine.IO ping/pong）：服务端 `pingInterval = 5s`、`pingTimeout = 5s`，断网/关闭页面后约 5~10 秒内触发 `disconnect`；由服务端发起，不受浏览器后台标签页定时器节流影响
- 同一账号允许多个标签页/设备同时在线（`userSockets` 存 `socketId` 集合），只有最后一个连接断开才标记离线
- 客户端 Socket.IO 自动重连；重连后发送 `room:reconnect` 恢复完整状态（刷新页面走 `room:join`），个人计时器自动续上

### 数据持久化与统计口径

- 默认使用本地 SQLite 文件 `server/studyroom.db`（自动创建）；设置 `LIBSQL_URL`（+ `LIBSQL_AUTH_TOKEN`）可切换到 Turso；Docker 中使用 `file:/app/data/studyroom.db`
- 数据表：`users`、`rooms`、`room_members`、`focus_sessions`、`chat_messages`、`user_settings`（v3 新增，存 `weekly_goal_minutes`）；`rooms.archived_at` 标记已归档房间（空房 / 管理员关闭 / 创建者删除都走归档，不物理删 `rooms` 与 `focus_sessions`，个人专注历史永久保留）
- 专注会话（`focus_sessions`）记录每次有效专注时段（≥10 秒落库）
- 统计与连续天数统一按北京时间（UTC+8）自然日划分（SQL 用 `date(start_time, '+8 hours')`，JS 用 +8h 的 ISO 日期切片）
- 排行榜只统计当前房间成员（`room_members JOIN focus_sessions`），离开房间从房间榜消失但个人历史保留；在线房间每 10 秒广播一次 `leaderboard:update`
- 接口输出统一经 `toPublicRoom` 脱敏：永远不返回 `password_hash`，只返回 `has_password`（0/1）
- SQLite 备份使用 `VACUUM INTO` 生成一致性快照（压缩碎片、不阻塞在线读），默认存到数据库同级的 `backups/` 目录，保留最近 7 份；恢复步骤见 `docs/deploy-linux.md`

### 白噪音

- Web Audio API 实时合成（白/粉/棕噪声 buffer + 滤波器 + 随机雨滴/鸟鸣/杯碟音 + LFO 调制），无需外部音频文件
- 纯本地播放，状态不同步服务端；退出房间自动停止

---

## 🧪 测试

```bash
cd server
npm test
```

`server/test/smoke.test.js` 会：

1. 在临时目录创建独立 SQLite 数据库，以 `PORT=3199` 启动一个新的服务进程（不会碰你的 `server/studyroom.db`）；
2. 依次验证 57 项断言：注册配置 / 邀请码 / 密码长度 / 安全头 / 请求体上限、房间基础与字段脱敏、Socket 进房、**个人计时器隔离**（两人同时各计各的、事件不串）、专注期可聊天、**暂停冻结与继续**、断线冻结 + 重连恢复、离开真正删成员（幽灵成员修复）、**空房归档后个人专注历史保留**、房主转让、大厅 `rooms:changed` 实时推送、周目标与月历接口、**管理员在线备份 / 列表 / 下载 / 文件名防穿越**；
3. 结束后自动关闭子进程并删除临时数据库与临时备份目录。

---

## 🎯 使用流程

1. **注册 / 登录** → 进入房间大厅
2. **创建或加入房间** → 可创建公开房间或有密码的私密房间；大厅卡片可「复制邀请链接」发给朋友
3. **开始自己的计时** → 在左侧「我的计时器」选择番茄钟 / 正计时 / 倒计时，随时暂停 / 继续 / 取消
4. **不想被打扰** → 点右上角「🔔 勿扰」开启个人勿扰模式，聊天区收起；想看消息点「查看消息」
5. **查看统计** → 个人主页查看累计专注、本周柱状图、周目标进度、月历打卡，点「导出周报图片」保存 PNG
6. **白噪音** → 房间顶部「白噪音」按钮选择雨声 / 森林 / 咖啡厅并调音量
7. **管理员备份** → 大厅右上角「⚙️ 管理」→「数据备份」→ 立即备份 / 下载到本地（首个注册用户自动成为管理员，请先自己注册再发邀请码给朋友）

---

## ⚠️ 注意事项

- 部署到公网时建议：设置强 `JWT_SECRET` 与 `REGISTER_CODE`（仅朋友可注册）、定期备份并下载备份文件、需要 PWA / 剪贴板完整体验时再上域名 + HTTPS（步骤见 `docs/deploy-linux.md`）
- 无密码私密房间仅创建者可见；有密码的私密房间所有登录用户可见、凭密码加入
- 房间人数上限 8 人；计时参数在服务端有钳制范围（番茄钟专注 5–60 分钟、休息 1–30 分钟、倒计时 60–7200 秒）
- 仅支持文字消息，不支持图片 / 文件
- 单进程内存计时：重启服务会清空进行中的个人计时器（已结算的 `focus_sessions` 已落库不受影响）
- 登录限流与注册限流是单进程内存计数（重启清零）；放在 Caddy/Nginx 后请设置 `TRUST_PROXY=1`，否则所有请求会共用代理 IP 的限流额度

---

## 🛠 更新记录

### v3.1（2026-12-19）上线前加固（P0）

- **修复空房清理误删专注记录**：房间空置 / 删除 / 管理员关闭改为归档（`rooms.archived_at`），不再删除 `focus_sessions`；房间接口与大厅过滤已归档房间（404 / 不展示），个人累计时长、月历打卡与最近记录永久保留
- **Docker 修复与 Linux 容器验证**：新增 `.dockerignore`（排除 Windows 本机 `node_modules`、`client/dist`、`.env`、本地 `.db`）；Dockerfile 只复制运行必需文件，加 `HEALTHCHECK`；`docker compose` 加 `init`、`stop_grace_period`、日志轮转；`server/index.js` 支持 `SIGTERM` 优雅退出并关闭数据库；新增 `docs/deploy-linux.md`。已在 Linux 容器沙箱用 buildah 验证多阶段构建、健康检查、注册与备份（该沙箱无法运行 runc 容器且以 Node 20 基础镜像替代验证，真实服务器请按部署文档执行 `docker compose up -d --build` 自测）
- **注册与安全加固**：新增 `REGISTER_CODE` 注册邀请码（前端注册页自动显示邀请码输入框）与 `GET /api/auth/config`；登录（30 次/15 分钟/IP）与注册（10 次/小时/IP）内存限流；引入 `helmet` 安全头；`express.json` 限制 100kb；注册密码最少 6 位；生产环境默认/弱 `JWT_SECRET` 直接拒绝启动
- **数据备份**：新增 `server/backup.js`（SQLite `VACUUM INTO` 在线备份，自动保留最近 7 份）、`POST /api/admin/backup`、`GET /api/admin/backups`、`GET /api/admin/backups/:filename`、命令行 `node server/scripts/backup.js`，管理面板新增「数据备份」区块
- **测试**：`server/test/smoke.test.js` 扩展到 57 项断言，新增邀请码 / 安全头 / 请求体上限 / 归档后专注历史保留 / 备份下载验证

### v3（2026-12-19）个人独立计时器 + 勿扰模式 + 统计增强 + Docker

- **计时模式重构**：取消「全房统一计时 / 全房禁言」，改为每人独立计时器（`userTimers` 按 userId 存储）；计时事件只发本人 `user:${userId}`，其他人只看到状态徽标；新增 `timer:pause / timer:resume`，暂停冻结倒计时与专注时长累计；断线冻结、重连 / 刷新自动恢复
- **勿扰模式**：个人本地开关（`localStorage`），开启后聊天区收起并显示「有新消息 N 条」，可展开查看 / 再收起；服务端移除专注期禁言校验
- **幽灵成员修复**：`room:leave`（含组件卸载、HTTP 兜底）真正 `DELETE room_members`，不再只把 status 改成 offline 占名额；离开时自动结算个人专注并触发房主转让 / 空房删除
- **密码房直链 / 刷新**：无 `location.state` 进入房间时先 HTTP 加入，遇到 403 密码错误弹出密码输入框，验证成功后再建立 Socket 连接
- **大厅体验**：新增 `rooms:changed` 实时推送（创建 / HTTP 加入 / 离开 / 删除 / 管理员关闭房间触发；客户端 250ms 防抖刷新 + 30 秒轮询兜底）；房间卡片新增「🔗 复制邀请链接」
- **统计增强**：新增 `user_settings.weekly_goal_minutes` 周目标（GET/PUT `/api/stats/goal`、dashboard 返回 `weekTotalSeconds` 与 `weeklyGoalMinutes`）；新增 `GET /api/stats/calendar?month=YYYY-MM` 月历打卡；个人主页新增周目标进度、月历热力图、纯前端 Canvas 导出周报 PNG
- **部署与测试**：新增 `Dockerfile`（多阶段构建）、`docker-compose.yml`、根目录 `.env.example`；新增 `server/test/smoke.test.js` 与 `server` 的 `npm test`；更新 README
- **代码清理**：删除房间级旧计时逻辑（`roomTimers`、`status:change` 手动切状态、全房广播计时事件）

### v2（2026-12-19）缺陷修复

- 修复 `RoomPage` 的 socket effect 依赖 `room` 对象导致反复发送 `room:join` 的问题；清理监听改为按具名函数逐个 `off`
- 修复 React StrictMode 开发态进房误发 `room:leave` 的问题（离开改为「真实卸载时延迟一个宏任务发送」）
- 修复连续学习天数 `streak` 恒为 0 的时区 bug：统计统一按北京时间（UTC+8）自然日
- 修复接口 / 广播泄露 `password_hash`：查询改为列白名单 + `toPublicRoom` 统一脱敏，只返回 `has_password`
- 移除应用层 2s 心跳与 5s 超时（后台标签页被节流易误判），改用 Socket.IO 协议层 ping/pong；同账号多标签页用 `Set` 管理连接，最后一个连接断开才离线
- 刷新 / 重进房间时保留个人状态与专注会话（v3 进一步改为个人计时器）
- 加入房间先判断「已是成员」再判断满员；容量检查与插入合并为单条 SQL，避免并发超员
- 删除房间的 4 条 DELETE 合并为 libsql `batch` 事务；删除死代码 `StatsPage.jsx`；新增 `concurrently` 依赖；`start.bat` 每次启动重新构建前端
# 虚拟自习室 Study Room

**一间「各自努力、彼此陪伴」的线上自习室。** 每个人有自己的番茄钟 / 正计时 / 倒计时，房间只提供安静的学习氛围，而不是统一上下课的教室。

React 18 + Express + Socket.IO + SQLite 全栈项目，从数据库设计、JWT 鉴权、实时通信、计时状态机到 UI 重做、自动化测试与本地演示模式完整实现。

![技术栈](https://img.shields.io/badge/React_18-Vite_6-2F725D?style=flat-square)
![后端](https://img.shields.io/badge/Express_4-Socket.IO_4-2F725D?style=flat-square)
![数据库](https://img.shields.io/badge/SQLite-@libsql/client-2F725D?style=flat-square)
![测试](https://img.shields.io/badge/server_npm_test-57_assertions-D98B2B?style=flat-square)

---

## 界面预览

| 首页 Landing | 个人主页 |
| :---: | :---: |
| ![首页](docs/screenshots/01-landing.png) | ![个人主页](docs/screenshots/02-home.png) |

| 自习大厅 | 自习房间 |
| :---: | :---: |
| ![自习大厅](docs/screenshots/03-lobby.png) | ![自习房间](docs/screenshots/04-room.png) |

![专注视图](docs/screenshots/05-focus.png)

---

## 项目定位

传统线上自习室很容易做成「统一上课」：所有人跟着同一个倒计时开始、结束，专注时还不能说话。但真实的自习需求更接近图书馆的一角——**安静、有同伴、但时间属于自己**。

这个项目围绕三条原则设计：

1. **独立计时，互不干扰**：每人一套计时器（番茄钟 / 正计时 / 倒计时），状态只由自己的计时决定，别人只看到「专注中 / 休息中」徽标。
2. **看得到陪伴，也可以不被打扰**：聊天不按专注期禁言，是否被打扰交给每个人的「勿扰模式」。
3. **专注被好好记录**：每次 ≥10 秒的专注都会落库，形成周柱状图、月历打卡、连续天数、周目标与可导出的周报图片。

同时，它也是一个面向考研复试展示的**全栈作品集项目**：功能闭环、有真实设计取舍、有数据库与实时通信细节、有测试与部署文档。

---

## 功能清单

| 模块 | 功能 |
| --- | --- |
| 用户与鉴权 | 昵称 + 密码注册 / 登录；JWT 鉴权；bcrypt 密码哈希；首个注册用户自动成为管理员 |
| 房间 | 公开 / 私密 / 密码房间；上限 8 人；创建者或管理员可关闭；空房自动归档 |
| 邀请与大厅 | 复制邀请链接；密码房直链 / 刷新进入时输入密码；大厅实时刷新 + 30 秒轮询兜底 |
| 房间检索 | 按房间名 / 创建者搜索；筛选全部 / 有空位 / 公开房 / 密码房并显示数量 |
| 个人计时器 | 番茄钟（专注 5–60 分钟、休息 1–30 分钟）、正计时、倒计时（1–120 分钟）；暂停 / 继续 / 取消 / 结束 |
| 实时状态 | 成员状态徽标（专注中 / 休息中 / 离线）；断线冻结计时，重连 / 刷新自动续上 |
| 勿扰模式 | 本地开关（localStorage 持久化，可随时开关）；开启后聊天区收起为「勿扰中 · 有新消息 N 条」，可展开查看 |
| 房间聊天 | 文字消息（最多 500 字），任何状态都可以发言；新消息自动滚动（勿扰时除外） |
| 专注视图 | 全屏只保留计时器、房间名与白噪音入口，Esc 退出 |
| 统计与周报 | 累计 / 今日专注、连续天数、学习次数；本周柱状图；最近记录；周目标进度；月历打卡；Canvas 导出周报 PNG |
| 房间排行榜 | 当前房间成员累计专注排行，每 10 秒广播刷新；离开房间即从房间榜消失 |
| 白噪音 | 雨声 / 森林 / 咖啡厅三种，Web Audio API 本地实时合成；可调音量；计时结束提示音 |
| 数据安全 | 注册邀请码；登录 / 注册限流；helmet 安全头；请求体 100kb 上限；生产环境弱 `JWT_SECRET` 拒绝启动 |
| 数据备份 | 管理员在管理面板一键备份 / 列表 / 下载；`VACUUM INTO` 在线备份；自动保留最近 7 份 |
| PWA | manifest、Service Worker 离线壳、桌面安装提示、新版 SVG / PNG 图标 |
| 演示模式 | 独立演示数据库与一键 seed 脚本，不污染真实数据；演示数据日期相对今天生成 |
| 测试 | `server/test/smoke.test.js`：HTTP + Socket.IO 共 57 项断言 |

---

## 快速体验

环境要求：**Node.js ≥ 18**（实测 Node 22）、**npm ≥ 9**。

### 方式一：演示数据模式（推荐，不影响真实数据）

```bash
npm run seed:demo   # 生成独立演示库 server/demo-studyroom.db
npm run demo        # 用演示库启动服务
```

打开 **http://localhost:3001**。

| 账号 | 密码 | 说明 |
| --- | --- | --- |
| 小满 | `demo123456` | 管理员，有今日 / 本周 / 月历专注记录，可直接查看周报 |
| 阿澈 | `demo123456` | 普通成员 |
| 密码房「安静写代码」 | `demo1234` | 私密密码房，可用于验证密码加入流程 |

演示数据每天自动按「今天」重新生成（今日 90 分钟、连续 14 天、周目标 600 分钟），任何时候拉下来都能看到完整统计。

### 方式二：Windows 一键启动（真实数据库）

双击根目录 `start.bat`：自动安装依赖、构建前端、启动服务并打开浏览器。真实数据保存在 `server/studyroom.db`。

### 方式三：开发模式

```bash
npm install
cd server && npm install
cd ../client && npm install
cd ..
npm run dev
```

浏览器打开 **http://localhost:5173**（Vite 代理 `/api` 与 `/socket.io` 到 3001 端口）。

### 方式四：Docker（可选）

```bash
cp .env.example .env        # 必填 JWT_SECRET；建议同时设置 REGISTER_CODE
docker compose up -d --build
```

Linux 服务器部署、HTTPS / Caddy、备份恢复步骤见 [`docs/deploy-linux.md`](docs/deploy-linux.md)。

---

## 技术栈与架构

| 层级 | 技术选型 |
| --- | --- |
| 前端 | React 18、React Router 6、Tailwind CSS 3、Vite 6、Socket.IO Client |
| 后端 | Node.js、Express 4、Socket.IO 4、helmet、express-rate 内存限流 |
| 数据库 | SQLite（`@libsql/client`，本地文件 / Turso / Docker 数据卷） |
| 认证 | JWT（jsonwebtoken）+ bcryptjs |
| 实时通信 | Socket.IO（WebSocket 优先，Engine.IO ping/pong 心跳，自动重连） |
| 音效 | Web Audio API（白噪音与提示音均为本地实时合成，无外部音频文件） |
| 部署 | Docker 多阶段构建、docker compose、数据卷持久化 |

```text
┌──────────────────────────── 浏览器 ────────────────────────────┐
│  React 18 + React Router + Tailwind                 PWA Shell │
│  Landing / 登录注册 / 个人主页 / 大厅 / 房间 / 专注视图        │
└───────────────┬───────────────────────────────┬────────────────┘
                │ HTTP REST (Axios + JWT)       │ WebSocket (Socket.IO)
                ▼                               ▼
┌──────────────────────────── Node.js 服务 ──────────────────────┐
│  Express 路由                    Socket.IO handlers            │
│  auth / rooms / stats / admin    userTimers 状态机              │
│  JWT 中间件 · 限流 · helmet      房间成员 / 聊天 / 重连 / 排行榜 │
└───────────────┬───────────────────────────────┬────────────────┘
                │ @libsql/client                │ VACUUM INTO
                ▼                               ▼
        SQLite 数据库文件                 backups/*.db（保留 7 份）
        users / rooms / room_members
        focus_sessions / chat_messages / user_settings
```

### 项目结构

```text
virtual-study-room/
├── package.json                  # 根脚本：dev / seed:demo / demo
├── start.bat                     # Windows 一键构建并启动
├── Dockerfile / docker-compose.yml / .dockerignore / .env.example
├── docs/
│   ├── deploy-linux.md           # Linux 部署 / HTTPS / 备份恢复
│   └── screenshots/              # README 界面截图
├── server/
│   ├── index.js                  # Express + Socket.IO 入口、安全中间件、优雅退出
│   ├── db.js                     # 表结构、预编译语句、北京时间口径、房间脱敏
│   ├── backup.js                 # SQLite 在线备份与保留策略
│   ├── middleware/               # JWT 鉴权、登录/注册限流
│   ├── routes/                   # auth / rooms / stats / admin
│   ├── socket/handlers.js        # 个人计时器状态机、成员、聊天、排行榜、重连
│   ├── scripts/
│   │   ├── seed-demo.js          # 生成独立演示库（日期相对今天）
│   │   ├── start-demo.js         # 用演示库启动服务
│   │   └── backup.js             # 命令行备份
│   └── test/smoke.test.js        # 57 项 HTTP + Socket.IO 断言
└── client/
    ├── public/                   # icon.svg / icon-192.png / icon-512.png / sw.js / manifest.json
    └── src/
        ├── pages/                # Landing / Login / Register / Home / Lobby / Room
        ├── components/           # AppHeader / AuthLayout / Timer / ChatBox / MemberList
        │                         # Leaderboard / WhiteNoise / PwaInstallBanner
        │                         # Icon / Logo / ui / Toast（公共设计系统）
        ├── context/              # AuthContext / SocketContext
        ├── services/api.js       # Axios 实例（自动附带 Token）
        └── utils/sounds.js       # 白噪音 + 计时结束提示音
```

---

## 核心设计

### 1. 个人独立计时器（服务端状态机）

计时器不是前端 `setInterval` 自己数的，而是服务端按 `userId` 维护的状态机：

- **状态**：`idle / focusing / resting / paused`，`pausedPhase` 记录暂停前阶段，`pausedReason` 区分手动暂停 `user` 与断线暂停 `offline`。
- **事件单播**：每个连接加入自己的 `user:${userId}` 房间，`timer:started / timer:tick / timer:phaseChange / timer:cancelled` 只发给本人及其多标签页，**不广播给同房间其他人**。
- **状态广播**：同房间其他人只通过 `member:status` / `members:update` 看到状态徽标变化（`focusing / resting / offline`），看不到你的倒计时。
- **阶段转换**：番茄钟专注结束自动进入个人休息并结算本次专注；休息结束回到 `idle`；倒计时到 0 回到 `idle` 并结算；正计时需手动结束。
- **暂停与断线**：暂停冻结剩余时间与累计时长；最后一个连接断开时置为 `paused(offline)`，重连后通过 `room:reconnect` 自动恢复，离线期间不计时。
- **结算**：离开房间、取消计时、结束计时或房间被关闭时清理计时器并写入 `focus_sessions`（≥10 秒才落库）。

> 计时状态保存在单进程内存中，个人本地使用 / 单容器部署完全足够；若未来多实例水平扩展，需要把 `userTimers`、`userSockets`、`userRooms` 迁移到 Redis 等共享存储。

### 2. 勿扰模式：本地开关，不打断别人

- 开关保存在 `localStorage` 的 `vsr_dnd` 键中，换房间仍保留，随时可开可关。
- 开启后聊天区折叠为「勿扰中 · 有新消息 N 条，点击查看」，不渲染消息、不自动滚动、不弹提示；点击可展开查看并继续发消息。
- 服务端不做专注期禁言：发消息是自由，是否被打扰由每个人自己决定。
- 勿扰只静音聊天，**不影响自己的计时器到点提示音**。

### 3. 断线与重连

- 使用 Socket.IO 协议层心跳（Engine.IO ping/pong）：服务端 `pingInterval = 5s`、`pingTimeout = 5s`，不受浏览器后台标签页定时器节流影响。
- 同一账号允许多个标签页 / 设备同时在线（`userSockets` 用 `Set` 保存 `socketId`），只有最后一个连接断开才标记离线。
- 重连后发送 `room:reconnect` 恢复完整房间状态（刷新页面走 `room:join`）。

### 4. 数据口径与持久化

- 数据表：`users`、`rooms`、`room_members`、`focus_sessions`、`chat_messages`、`user_settings`。
- 统计、连续天数、月历统一按**北京时间（UTC+8）自然日**划分：SQL 使用 `date(start_time, '+8 hours')`。
- 排行榜只统计当前房间成员（`room_members JOIN focus_sessions`），在线房间每 10 秒广播。
- 房间关闭 / 空房清理走**归档软删除**（`rooms.archived_at`），不物理删除 `focus_sessions`，个人历史永久保留。
- 接口输出经 `toPublicRoom` 脱敏，不返回 `password_hash`，只返回 `has_password`（0/1）。
- 邀请链接不暴露密码；密码房通过 HTTP 加入校验后再建立 Socket 连接。

### 5. UI v4 设计系统

- **配色**：暖白纸感背景（`#F6F3EC` / `#FBF9F4`）、墨绿品牌色（`primary 50–900`，主色 `#2F725D`）、琥珀专注色（`#D98B2B`）与休息绿（`#3F8F73`）。
- **组件化**：`Icon.jsx` 手写 SVG 图标表（无 emoji、无额外图标依赖）、`Logo.jsx`、`ui.jsx`（Button / Card / Input / Modal / ConfirmDialog / Toggle / Badge / Skeleton / EmptyState / Avatar）、`Toast.jsx`、`AppHeader.jsx`、`AuthLayout.jsx`。
- **交互细节**：全局 `focus-visible` 焦点环、Modal 支持 Esc / 遮罩关闭并锁定页面滚动、自定义 ConfirmDialog 替代原生 `confirm`、Toast 替代原生 `alert`、骨架屏加载态、`prefers-reduced-motion` 兼容、移动端自适应。
- **无图片依赖**：Logo、favicon、PWA 图标全部由 SVG / 代码绘制。

### 6. 白噪音与提示音

- 雨声 / 森林 / 咖啡厅由 Web Audio API 实时合成（白 / 粉 / 棕噪声 + 滤波器 + 随机雨滴 / 鸟鸣 / 杯碟音 + LFO），纯本地播放，退出房间自动停止。
- 计时阶段结束播放 Web Audio 合成提示音：专注结束为上行四音，休息结束为下行三音，静默失败不影响计时。

---

## 测试与质量

```bash
cd server
npm test
```

`smoke.test.js` 会在临时目录创建独立 SQLite 数据库，以 `PORT=3199` 启动子进程，依次验证 57 项断言：

- 注册配置 / 邀请码 / 密码长度 / 安全头 / 请求体上限；
- 房间创建与字段脱敏、密码房校验、满员判断；
- Socket 进房、**个人计时器隔离**（两人同时各计各的、事件不串）；
- 专注期可聊天、暂停冻结与继续、断线冻结 + 重连恢复；
- 离开真正删除 `room_members`、空房归档后个人专注历史保留、房主转让；
- 大厅 `rooms:changed` 实时推送、周目标与月历接口；
- 管理员在线备份 / 列表 / 下载 / 文件名防穿越。

前端构建验证：

```bash
cd client
npm run build
```

---

## 安全与边界

- 生产环境弱 / 默认 `JWT_SECRET` 拒绝启动；支持 `REGISTER_CODE` 注册邀请码。
- 登录 30 次 / 15 分钟 / IP、注册 10 次 / 小时 / IP 内存限流；放在反向代理后设置 `TRUST_PROXY=1`。
- 已知边界：单进程内存计时器，重启服务会清空中进行中的计时（已结算记录已落库）；聊天仅支持文字；无好友 / 私信系统；不做公网多租户与高并发承诺。
- `.gitignore` 已排除本地数据库、备份、`.env`、截图临时产物等。

---

## 更新记录

### v4.0（2026-12-20）UI v4 与作品集包装

- **设计系统重做**：暖白 / 墨绿 / 琥珀配色、纸感背景、阴影与动效；新增 `Icon / Logo / ui / Toast / AppHeader / AuthLayout` 公共组件，全站去除 emoji。
- **新增 Landing 首页**：品牌 Hero、设计理念、功能亮点、本地运行指引与页脚，未登录用户先看到产品而不是登录框。
- **页面重做**：登录 / 注册（分栏品牌区、密码显隐）、个人主页（统计四卡、周柱状图、月历、周目标、周报导出）、大厅（搜索 / 筛选 / 管理面板 / 自定义确认弹窗 / Toast）、房间页（三栏布局、全屏专注视图、计时提示音、白噪音新面板）。
- **演示模式**：新增独立演示库与 `seed:demo` / `demo` 脚本，演示数据日期相对今天生成，不污染真实数据库。
- **品牌资源**：新版 SVG Logo / favicon / manifest 配色与 192、512 PNG 图标；PWA 安装提示改为右下角并降低层级，避免遮挡弹窗与聊天输入框。
- **工程与文档**：`start.bat` 去除 emoji 输出；README 作品集化并加入界面截图；Service Worker 缓存版本升级。

### v3.1（2026-12-19）上线前加固

- 空房清理改为归档软删除，保留个人专注记录；Docker 多阶段构建修复与 Linux 容器验证；注册邀请码、登录 / 注册限流、helmet、100kb 请求体上限、密码最少 6 位、生产弱密钥拒绝启动；SQLite 在线备份（`VACUUM INTO`，保留 7 份）与管理面板下载；测试扩展到 57 项断言。

### v3.0（2026-12-19）个人独立计时器 + 勿扰模式

- 取消全房统一计时与专注期禁言，改为按用户维度维护计时状态机；新增番茄钟 / 正计时 / 倒计时与暂停 / 继续；新增本地勿扰模式；修复幽灵成员占位、密码房直链进入、大厅实时刷新；统计新增周目标、月历打卡与周报导出；Docker 化与首版测试。

### v2.0（2026-12-19）缺陷修复

- 修复 Socket effect 重复 `room:join`、React StrictMode 误触发离开、连续天数时区 bug（统一北京时间）、接口泄露 `password_hash`；改用 Socket.IO 协议层心跳；加入房间的容量检查合并为单条 SQL；`start.bat` 每次启动重新构建前端。

---

## 后续可扩展方向

- 好友与固定自习小组：邀请码 / 房间成员白名单，减少公网陌生人。
- 学习任务清单与每日计划：与番茄钟绑定的待办项（本地或服务端）。
- 更多统计视图：专注时段分布、科目标签、周报对比。
- 若需要多实例部署：将内存计时器与 Socket 映射迁移到 Redis，并引入消息队列。
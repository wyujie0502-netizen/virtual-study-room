# 虚拟自习室 Study Room

**一间「各自努力、彼此陪伴」的线上自习室。** 每个人有自己的番茄钟 / 正计时 / 倒计时，房间只提供安静的学习氛围，而不是统一上下课的教室。

React 18 + Express + Socket.IO + SQLite 全栈项目，从数据库设计、JWT 鉴权、实时通信、计时状态机、好友与邀请系统、三层学习计划，到移动端布局重构、UI 设计系统、自动化测试与 Render 部署配置完整实现。

> 给下一个接手 Agent：先读 [`HANDOFF.md`](HANDOFF.md)，里面有项目约束、当前状态、验证口径、已知边界与下一步优先级。

![技术栈](https://img.shields.io/badge/React_18-Vite_6-2F725D?style=flat-square)
![后端](https://img.shields.io/badge/Express_4-Socket.IO_4-2F725D?style=flat-square)
![数据库](https://img.shields.io/badge/SQLite-@libsql/client-2F725D?style=flat-square)
![测试](https://img.shields.io/badge/server_npm_test-130_assertions-D98B2B?style=flat-square)

---

## 界面预览

| 首页 Landing | 个人主页（三层学习计划） |
| :---: | :---: |
| ![首页](docs/screenshots/01-landing.png) | ![个人主页](docs/screenshots/02-home.png) |

| 自习大厅（房间码 / 公开房 / 密码房） | 自习房间（桌面三栏） |
| :---: | :---: |
| ![自习大厅](docs/screenshots/03-lobby.png) | ![自习房间](docs/screenshots/04-room.png) |

| 全屏专注视图 | 好友与私聊 |
| :---: | :---: |
| ![专注视图](docs/screenshots/05-focus.png) | ![好友页](docs/screenshots/06-friends.png) |

| 我的学习计划（三层结构） | 移动端主页 |
| :---: | :---: |
| ![学习计划](docs/screenshots/07-plan.png) | ![移动端主页](docs/screenshots/08-mobile-home.png) |

| 移动端学习计划 | 移动端房间（上半屏计时 / 下半屏 3 Tab） | 移动端好友 |
| :---: | :---: | :---: |
| ![移动端计划](docs/screenshots/09-mobile-plan.png) | ![移动端房间](docs/screenshots/10-mobile-room.png) | ![移动端好友](docs/screenshots/11-mobile-friends.png) |

---

## 项目定位

传统线上自习室很容易做成「统一上课」：所有人跟着同一个倒计时开始、结束，专注时还不能说话。但真实的自习需求更接近图书馆的一角——**安静、有同伴、但时间属于自己**。

v5 围绕四条原则设计：

1. **独立计时，互不干扰**：每人一套计时器（番茄钟 / 正计时 / 倒计时），状态只由自己的计时决定；别人只看到「专注中 / 休息中」，以及你**自愿展示**的「正在做什么」。
2. **看得到陪伴，也可以不被打扰**：聊天不按专注期禁言，是否被打扰交给每个人的「勿扰模式」；不想展示具体学习内容时，一键切到「仅显示专注中」。
3. **目标、计划、专注形成闭环**：个人主页维护长期目标 → 阶段目标 → 每日任务三层计划，每日任务可直接带入计时器，专注时长自动回写到任务与科目占比；计划仅自己可见。
4. **像一个真正能给朋友用的产品**：完整好友与 1v1 私聊、房间码、房主免密邀请链接、定向邀请、移动端优先布局、可安装 PWA、Render 一键部署配置。

同时，它也是一个面向考研复试展示的**全栈作品集项目**：功能闭环、有真实设计取舍、有数据库与实时通信细节、有 130 项自动化测试与部署文档。

---

## 功能清单

| 模块 | 功能 |
| --- | --- |
| 用户与鉴权 | 昵称 + 密码注册 / 登录；JWT 鉴权；bcrypt 哈希；首个注册用户自动成为管理员；注册自动生成 6 位唯一好友码 |
| 好友全套 | 好友码 / 完整昵称精确搜索（不做模糊搜索避免打扰）；备注申请、同意 / 拒绝 / 撤回 / 重发；双向申请自动通过；删除好友；拉黑 / 解除拉黑；在线 / 专注 / 休息 / 离线与所在房间；好友列表未读私聊数；社交红点汇总 |
| 1v1 私聊 | 仅好友可私聊，拉黑后双向禁止；HTTP 发送 + Socket 实时推送；未读数、已读标记；简单文字消息（≤500 字） |
| 房间类型 | 只保留**公开房 / 密码房**两种；上限 8 人；创建生成 6 位房间码；创建者或管理员可删除；空房自动归档；密码房必须设置 ≥3 位密码并在大厅可见（加入需密码） |
| 房间码与邀请 | 输入 6 位房间码快速查询 / 加入；复制房间码；房主可重置房间码（旧码立即失效）；房主专属免密邀请链接可复制 / 重置；**所有成员**都可向好友发定向邀请（7 天有效）：公开房免密，密码房仅房主发出的邀请 / 邀请链接免密，非房主邀请接受时需输入房间密码；可在「房间邀请」Tab 接受 / 拒绝 |
| 三层学习计划 | 长期目标 → 阶段目标 → 每日任务；阶段目标可关联长期目标或独立存在；长期进度自动取关联阶段平均，阶段有任务时按完成数 / 总数、无任务时用手动进度兜底；任务支持今天 / 明天 / 之后 / 已逾期分组、科目、预计时长、完成切换、编辑、删除；今天未完成任务一键顺延到明天；支持标记目标完成 / 恢复进行；**仅自己可见** |
| 个人计时器 | 番茄钟（专注 5–60 分钟、休息 1–30 分钟）、正计时、倒计时（1–120 分钟）；暂停 / 继续 / 取消 / 结束；可从今日任务下拉带入；≥10 秒专注自动结算并回写任务专注时长 |
| 正在做什么 | 开始前可选今日任务或自由填写（≤40 字）；「同屋可见 / 仅显示专注中」随时切换；专注中可实时修改并保存；暂停 / 休息时不展示具体内容；刷新 / 重连恢复；下次默认带出上次内容 |
| 实时状态 | 成员状态徽标（专注中 / 休息中 / 离线）；断线冻结计时，重连 / 刷新自动续上；每个成员计时完全独立 |
| 勿扰模式 | 本地开关（localStorage 持久化）；开启后聊天区收起 / 不自动弹提醒，可展开查看；不按专注期禁言 |
| 房间聊天 | 文字消息（≤500 字），任何状态都可以发言；新消息自动滚动（勿扰时除外）；移动端未读徽标 |
| 专注视图 | 全屏只保留计时器、正在做什么、房间名与白噪音入口；显示「屏幕常亮中」；Esc 退出 |
| 移动端适配 | 底部 3 Tab（主页 / 大厅 / 好友）；房间页顶部紧凑栏 + 上半屏固定计时器 / 正在做什么 + 下半屏 3 Tab（计时 / 聊天带未读 / 房间）；适配安全区与触摸滚动 |
| PWA 与设备能力 | 可安装 PWA、Service Worker 离线壳；专注时尝试 Screen Wake Lock 保持亮屏（不支持自动降级）；周报 Web Share 优先调用系统分享，不支持时下载 PNG |
| 统计与周报 | 累计 / 今日专注、连续天数、学习次数；本周柱状图；最近记录（任务 / 活动 / 科目）；周目标进度；月历打卡；**本周科目专注占比**；Canvas 导出周报 PNG |
| 房间排行榜 | 当前房间成员累计专注排行，每 10 秒广播刷新；离开房间即从房间榜消失 |
| 白噪音 | 雨声 / 森林 / 咖啡厅三种，Web Audio API 本地实时合成；可调音量；计时结束提示音 |
| 数据安全 | 注册邀请码；登录 / 注册限流；helmet 安全头；请求体 100kb 上限；密码最少 6 位；生产环境弱 `JWT_SECRET` 拒绝启动；接口脱敏（不返回 `password_hash` / 他人 `invite_token`） |
| 数据备份 | 管理员在管理面板一键备份 / 列表 / 下载；`VACUUM INTO` 在线备份；自动保留最近 7 份 |
| 演示模式 | 独立演示库与一键 seed（默认不污染真实数据）；固定好友码 / 房间码 / 邀请令牌与相对今天生成的日期，方便 README、截图与验收 |
| 部署 | Docker 多阶段构建、docker compose、数据卷持久化；新增 `render.yaml` 与 Render 公网部署指南（免费套餐 / 持久盘说明） |
| 测试 | `server/test/smoke.test.js`：HTTP + Socket.IO 共 130 项断言 |

---

## 快速体验

环境要求：**Node.js ≥ 18**（实测 Node 22）、**npm ≥ 9**。

> 如果 PowerShell 提示「无法将 npm 识别为 cmdlet」，请把 Node 安装目录加进 PATH 再执行，或直接用 Node 完整路径 / 重新打开终端。

### 方式一：演示数据模式（推荐，不影响真实数据）

```bash
npm run seed:demo   # 生成独立演示库 server/demo-studyroom.db
npm run demo        # 用演示库启动服务
```

打开 **http://localhost:3001**。演示账号密码统一为 `demo123456`：

| 昵称 | 好友码 | 角色 / 演示看点 |
| --- | --- | --- |
| 小满 | `XM7K2P` | 管理员；完整三层计划（2028 考研上岸 → 4 个阶段目标 + 今日 / 明日任务）；有好友、待处理申请、未读私聊、3 条房间邀请（含密码房非房主邀请） |
| 阿澈 | `AC9R4T` | 普通成员；「深夜自习室」「早八冲刺（密码房）」房主；小满的好友 |
| 夏至 | `XZ3M8W` | 小满好友，有未读私聊；「晨读打卡」房主 |
| 青禾 | `QH6N2Y` | 小满好友；向小满发出密码房「早八冲刺」的非房主邀请（接受需密码 `demo1234`） |
| 山风 | `SF5J9B` | 小满发出待处理申请；「满员模考室」房主；被小满拉黑演示 |
| 阿橘 | `AJ8D3Q` | 向小满发出好友申请（待处理） |
| 松果 | `SG2H7C` | 小满非好友，可用于测试好友码精确搜索与加好友 |
| 晚舟 | `WZ4K9M` | 小满好友；收到小满（作为房主）发出的密码房免密邀请 |
| 半山 | `BS6T3N` | 被小满拉黑，用于黑名单演示 |

演示房间：

| 房间 | 类型 | 房间码 | 加入密码 | 房主 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 深夜自习室 | 公开房 | `SYK8M2` | — | 阿澈 | 房主邀请链接免密 |
| 考研冲刺 · 408 | 公开房 | `KY4Z8C` | — | 小满 | 小满已加入，适合直接看桌面 / 移动端房间 |
| 晨读打卡 | 公开房 | `CD7X3N` | — | 夏至 | — |
| 安静写代码 | 密码房 | `AJ6D9P` | `demo1234` | 小满 | 小满持有免密邀请链接 |
| 满员模考室 | 公开房 | `MK2W5R` | — | 山风 | 8/8 人，展示满员状态 |
| 早八冲刺 | 密码房 | `BZ8Y4H` | `demo1234` | 阿澈 | 青禾（非房主）邀请小满，接受需密码 |

演示数据每次执行 `seed:demo` 都会按「今天」重新生成（今日 90 分钟、连续 14 天、周目标 600 分钟、近期专注带活动 / 任务 / 科目），任何时候拉下来都能看到完整统计。

### 方式二：Windows 一键启动（真实数据库）

双击根目录 `start.bat`（或 `启动自习室.bat`）：自动安装依赖、构建前端、启动服务并打开浏览器。真实数据保存在 `server/studyroom.db`。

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

Linux 服务器部署、HTTPS / Caddy、备份恢复步骤见 [`docs/deploy-linux.md`](docs/deploy-linux.md)；公网免费部署见 [`docs/deploy-render.md`](docs/deploy-render.md)。

---

## 技术栈与架构

| 层级 | 技术选型 |
| --- | --- |
| 前端 | React 18、React Router 7、Tailwind CSS 3、Vite 6、Socket.IO Client |
| 后端 | Node.js、Express 4、Socket.IO 4、helmet、内存限流 |
| 数据库 | SQLite（`@libsql/client`，本地文件 / Turso / Docker 数据卷 / Render 容器盘） |
| 认证 | JWT（jsonwebtoken）+ bcryptjs |
| 实时通信 | Socket.IO（WebSocket 优先，Engine.IO ping/pong 心跳，自动重连） |
| 浏览器能力 | Web Audio API、Screen Wake Lock API（能力检测降级）、Web Share API（降级 PNG 下载）、Service Worker / PWA |
| 部署 | Docker 多阶段构建、docker compose、数据卷持久化、Render Blueprint |

```text
┌──────────────────────────── 浏览器 ────────────────────────────┐
│  React 18 + React Router + Tailwind                 PWA Shell │
│  Landing / 登录注册 / 个人主页(计划) / 大厅 / 房间 / 好友     │
└───────────────┬───────────────────────────────┬────────────────┘
                │ HTTP REST (Axios + JWT)       │ WebSocket (Socket.IO)
                ▼                               ▼
┌──────────────────────────── Node.js 服务 ──────────────────────┐
│  Express 路由                    Socket.IO handlers            │
│  auth / rooms / friends /        userTimers 状态机 · 正在做什么 │
│  invites / plans / stats / admin 房间成员 / 聊天 / 重连 / 排行榜│
│  JWT 中间件 · 限流 · helmet      私聊推送 / 邀请 / 社交红点刷新 │
└───────────────┬───────────────────────────────┬────────────────┘
                │ @libsql/client                │ VACUUM INTO
                ▼                               ▼
        SQLite 数据库文件                 backups/*.db（保留 7 份）
        users / friendships / user_blocks / private_messages
        rooms / room_members / room_invites / chat_messages
        goals / tasks / focus_sessions / user_settings
```

### 项目结构

```text
virtual-study-room/
├── package.json                  # 根脚本：dev / seed:demo / demo
├── start.bat / 启动自习室.bat     # Windows 一键构建并启动
├── Dockerfile / docker-compose.yml / .dockerignore / .env.example
├── render.yaml                   # Render Blueprint（Docker + 免费套餐）
├── docs/
│   ├── deploy-linux.md           # Linux 部署 / HTTPS / 备份恢复
│   ├── deploy-render.md          # Render 公网部署 / 持久盘 / 常见问题
│   └── screenshots/              # README 界面截图（桌面 + 移动端）
├── server/
│   ├── index.js                  # Express + Socket.IO 入口、安全中间件、优雅退出
│   ├── db.js                     # 全部表结构、预编译语句、北京时间口径、脱敏
│   ├── backup.js                 # SQLite 在线备份与保留策略
│   ├── middleware/               # JWT 鉴权、登录/注册限流
│   ├── routes/                   # auth / rooms / friends / invites / plans / stats / admin
│   ├── socket/handlers.js        # 个人计时器状态机、正在做什么、成员、聊天、重连、排行榜
│   ├── utils/                    # codes.js（好友码/房间码/邀请令牌）、time.js、inviteView.js
│   ├── scripts/                  # seed-demo.js / start-demo.js / backup.js
│   └── test/smoke.test.js        # 130 项 HTTP + Socket.IO 断言
└── client/
    ├── public/                   # icon / manifest / sw.js
    └── src/
        ├── pages/                # Landing / Login / Register / Home / Lobby / Room / Friends / InviteJoin
        ├── components/           # BottomNav / PlanPanel / Timer / ChatBox / MemberList
        │                         # Leaderboard / WhiteNoise / PwaInstallBanner / AppHeader
        │                         # Icon / Logo / ui / Toast（公共设计系统）
        ├── context/              # AuthContext / SocketContext
        ├── services/api.js       # Axios 实例（自动附带 Token）
        └── utils/                # sounds.js / redirect.js
```

---

## 核心设计

### 1. 个人独立计时器与「正在做什么」

计时器不是前端 `setInterval` 自己数的，而是服务端按 `userId` 维护的状态机：

- **状态**：`idle / focusing / resting / paused`，`pausedPhase` 记录暂停前阶段，`pausedReason` 区分手动暂停 `user` 与断线暂停 `offline`。
- **事件单播**：每个连接加入自己的 `user:${userId}` 房间，`timer:started / timer:tick / timer:phaseChange / timer:cancelled / timer:activityUpdated` 只发给本人及其多标签页，**不广播给同房间其他人**。
- **状态广播**：同房间其他人只通过 `member:status / member:activity / members:update` 看到状态徽标与「正在做什么」的可见结果，看不到你的倒计时。
- **正在做什么**：专注时可绑定今日任务或自由填写（≤40 字），并实时切换可见性。服务端只在「focusing 且可见」时把 `activity` 下发 / 广播给同房间成员；暂停、休息时只显示「专注中 / 休息中」，不泄露内容。可见性偏好会记住，下次开始聚焦默认沿用，并写入 `focus_sessions`。
- **任务联动**：`timer:activity` 支持 `taskId`，绑定任务后计时快照携带 `taskId / taskTitle / taskSubject`；结算时把 `taskId / taskTitle / subject / activity` 写入 `focus_sessions`，并回写任务累计专注时长与本周科目占比。专注中切换任务会先结算旧任务分段，再从切换时刻创建新分段，避免整段时长归到最后一个任务。
- **阶段转换**：番茄钟专注结束自动进入个人休息并结算；休息结束回到 `idle`；倒计时到 0 回到 `idle` 并结算；正计时需手动结束。
- **暂停与断线**：暂停冻结剩余时间与累计时长；暂停后直接结束只落库暂停前累计的 running 时长，不补记暂停间隔；最后一个连接断开时置为 `paused(offline)`，重连后恢复，离线期间不计时。
- **结算**：离开房间、取消计时、结束计时或房间被关闭时清理计时器并写入 `focus_sessions`（≥10 秒才落库）。

> 计时状态保存在单进程内存中，个人本地使用 / 单容器部署完全足够；若未来多实例水平扩展，需要把 `userTimers`、`userSockets`、`userRooms` 迁移到 Redis 等共享存储。

### 2. 勿扰模式：本地开关，不打断别人

- 开关保存在 `localStorage` 的 `vsr_dnd` 键中，换房间仍保留，随时可开可关。
- 开启后聊天区折叠为「勿扰中 · 有新消息 N 条，点击查看」，不渲染消息、不自动滚动、不弹提示；点击可展开查看并继续发消息。
- 服务端不做专注期禁言：发消息是自由，是否被打扰由每个人自己决定。
- 勿扰只静音聊天，**不影响自己的计时器到点提示音**。

### 3. 好友、私聊与房间邀请

- **好友码**：注册时生成 6 位无易混字符的好友码（如 `XM7K2P`）；搜索接口只支持好友码或完整昵称精确匹配，不做模糊搜索，避免搜到陌生人 / 打扰别人。
- **好友申请**：可带 ≤100 字备注；支持同意 / 拒绝 / 撤回 / 被拒后重发；若双方互相发出申请则自动成为好友；拉黑会同时解除好友关系，拉黑后双方不能申请、邀请或私聊。
- **1v1 私聊**：仅 accepted 好友可收发；HTTP 发送后通过 `private:message` 只推给接收方；拉取记录自动标记已读，好友列表展示未读数。
- **房间码**：所有房间创建时生成 6 位唯一房间码；大厅可直接输入房间码查询并加入；房主可重置，旧码立即失效。
- **房主免密邀请链接**：每间房有独立 `invite_token`，只有房主视角的 room 对象和 `room:state` 会携带；公开房打开即可加入，密码房通过该链接加入可免密；重置后旧链接立即失效；非房主任何接口都拿不到令牌。
- **定向邀请**：所有房间成员都可向自己的好友发邀请（7 天有效）；公开房接受免密；密码房只有「邀请人是房主」时免密，非房主发出的邀请在对方接受时必须输入正确房间密码；被邀请人可在「房间邀请」Tab 查看「免密 / 接受需密码」并接受或拒绝；同一房间对同一好友同时只允许一条 pending 邀请。
- **可见性边界**：好友列表展示对方在线 / 专注 / 休息 / 离线与所在房间，但**不展示**对方的「正在做什么」与个人学习计划；「正在做什么」只对同房间成员按可见性开关展示。

### 4. 三层学习计划

- 数据模型：`goals`（`goal_type = long_term | stage`，阶段可选 `parent_id` 关联长期目标，`manual_progress` 兜底）→ `tasks`（可选 `goal_id` 关联阶段目标，带科目、预计分钟、计划日期、完成状态）。
- **进度算法**：阶段目标完成时 = 100%；否则若有关联任务 = `完成任务数 / 关联任务数`；否则用 `manual_progress`。长期目标完成时 = 100%；否则若有关联阶段（不含已放弃）= 各阶段进度平均；否则用 `manual_progress`。全部在服务端计算，前端只展示。
- **每日任务**：按「已逾期 / 今天 / 明天 / 之后」自动分组；支持科目、预计时长、标记完成、编辑、删除；今天未完成任务可一键顺延到明天（仅修改日期，不覆盖已完成任务）。
- **专注关联**：任务可被计时器选为「今日任务」，专注结算后累计 `focusedSeconds`；主页额外展示本周各科专注占比 `subjectStats`。
- **隐私**：`/api/plans` 所有读写都按 `req.user.id` 隔离，仅本人可见。

### 5. 移动端优先布局与浏览器能力

- **底部 3 Tab**（主页 / 大厅 / 好友）：`BottomNav` 使用 `useSocialSummary` 汇总待处理申请 + 房间邀请 / 未读私聊红点，并随 `social:refresh` 实时刷新。
- **房间页移动端（< md）**：`h-dvh` 纵向布局；顶部紧凑栏（离开 / 房间名 / 可复制房间码 / 勿扰 / 白噪音 / 更多操作）；上半屏固定计时器与「正在做什么」（最大 58dvh 内部滚动）；下半屏 3 Tab：**计时**（今日任务可点选带入 + 独立计时 + 亮屏提示）、**聊天**（带未读徽标）、**房间**（成员 / 排行榜 / 房间信息与邀请）。
- **桌面端**：保留三栏布局，顶部增加房间码复制与屏幕常亮徽标；头像菜单进入好友页；专注视图全屏。
- **Screen Wake Lock**：仅专注中请求；监听 `visibilitychange` 重新申请；结束 / 退出时释放；浏览器不支持或拒绝时自动降级为提示，不影响计时。专注视图显示「屏幕常亮中」。
- **Web Share**：周报优先 `navigator.canShare({ files })` + `navigator.share` 调起系统分享；不支持或分享失败时降级为下载 PNG；用户主动取消系统分享时不重复下载。

### 6. 断线、重连与数据口径

- 使用 Socket.IO 协议层心跳（Engine.IO ping/pong）：服务端 `pingInterval = 5s`、`pingTimeout = 5s`，不受浏览器后台标签页定时器节流影响。
- 同一账号允许多个标签页 / 设备同时在线（`userSockets` 用 `Set` 保存 `socketId`），只有最后一个连接断开才标记离线。
- 重连后恢复完整房间状态（包括计时、正在做什么与可见性）；刷新页面走 `room:join`。
- 统计、连续天数、月历统一按**北京时间（UTC+8）自然日**划分：SQL 使用 `date(start_time, '+8 hours')`；`room_invites.expires_at` 使用 SQLite UTC 时间并保留 7 天。
- 排行榜只统计当前房间成员（`room_members JOIN focus_sessions`），在线房间每 10 秒广播。
- 房间关闭 / 空房清理走**归档软删除**（`rooms.archived_at`），不物理删除 `focus_sessions`，个人历史永久保留。
- 接口输出经 `toPublicRoom` 脱敏，不返回 `password_hash`；`password_hash` 仅用于 bcrypt 校验；`invite_token` 只返回给房主。

### 7. UI 设计系统

- **配色**：暖白纸感背景（`#F6F3EC` / `#FBF9F4`）、墨绿品牌色（`primary 50–900`，主色 `#2F725D`）、琥珀专注色（`#D98B2B`）与休息绿（`#3F8F73`）。
- **组件化**：`Icon.jsx` 手写 SVG 图标表（无 emoji、无额外图标依赖）、`Logo.jsx`、`ui.jsx`（Button / Card / Input / Modal / ConfirmDialog / Toggle / Badge / Skeleton / EmptyState / Avatar）、`Toast.jsx`、`AppHeader.jsx`、`AuthLayout.jsx`、`BottomNav.jsx`、`PlanPanel.jsx`。
- **交互细节**：全局 `focus-visible` 焦点环、Modal 支持 Esc / 遮罩关闭并锁定页面滚动、底部抽屉适配移动端、自定义 ConfirmDialog 替代原生 `confirm`、Toast 替代原生 `alert`、骨架屏加载态、`prefers-reduced-motion` 兼容、安全区 padding、触摸滚动优化。
- **无图片依赖**：Logo、favicon、PWA 图标全部由 SVG / 代码绘制。

### 8. 白噪音与提示音

- 雨声 / 森林 / 咖啡厅由 Web Audio API 实时合成（白 / 粉 / 棕噪声 + 滤波器 + 随机雨滴 / 鸟鸣 / 杯碟音 + LFO），纯本地播放，退出房间自动停止。
- 计时阶段结束播放 Web Audio 合成提示音：专注结束为上行四音，休息结束为下行三音，静默失败不影响计时。

---

## 测试与质量

```bash
cd server
npm test
```

`smoke.test.js` 会在临时目录创建独立 SQLite 数据库，以 `PORT=3199` 启动子进程，依次验证 130 项断言：

- **[1]–[10] 基础回归**：注册配置 / 邀请码 / 密码长度 / 安全头 / 请求体上限；房间创建与字段脱敏、密码房校验、满员判断；Socket 进房、个人计时器隔离、专注期可聊天、暂停冻结 / 继续、断线冻结 + 重连恢复、离开删除成员 / 房主转让 / 空房归档保留历史；大厅 `rooms:changed`；周目标与月历；管理员在线备份 / 列表 / 下载 / 防穿越。
- **[11] 好友全套**：注册返回 6 位好友码；`/auth/me` 与 `/friends` 返回好友码；好友码 / 完整昵称精确搜索（模糊片段不命中）；申请备注、pending_out、同意、删除、拒绝、重发、撤回；拉黑 / 双向关系限制 / 解除；双向申请自动通过；非好友私聊 403；私聊收发、未读、已读、fromMe。
- **[12] 房间码与邀请**：房间码生成 / 查询 / 重置权限 / 旧码失效；房主 `invite_token` 与非房主不泄露；邀请链接重置 / 旧链接 404 / 免密加入；密码房缺密码创建被拒；公开房定向邀请免密、重复 409、非好友 403、非被邀请人 403、接受加入；密码房房主邀请免密、非房主邀请需密码（无 / 错 403、正确 200）。
- **[13] 三层学习计划**：今天 / 明天返回；长期 / 阶段 / 独立目标创建；手动进度兜底；长期取阶段平均；有任务后自动进度与完成联动；今日未完成一键顺延只移未完成项；计划仅自己可见；删除目标。
- **[14] Socket 与隐私**：房主 `room:state` 带 `invite_token`、非房主不带；`timer:started` 返回 activity / taskId / taskTitle / taskSubject；同屋 focusing 可见活动；专注中切换不可见后成员列表与 `member:activity` 均为 null；切回可见并切任务实时广播；1v1 私聊 `private:message` 只推接收方；结束计时结算≥10 秒；非专注态修改活动报错；任务累计 `focusedSeconds`；dashboard `subjectStats` 科目占比；专注记录 `taskId / taskTitle / subject / activity`；暂停后直接结束不补记暂停间隔；任务 A → B 在切换点分别结算两段专注记录。

前端构建验证：

```bash
cd client
npm run build
```

前端无头 Chrome 端到端验证覆盖（桌面 + 390×844 移动端）：

- 登录 / 主页三层计划展示与添加任务抽屉 / 好友页精确搜索、好友申请弹窗、私聊发送 / 房间邀请 Tab 的「接受需密码」标识；
- 大厅房间码卡片、创建房间只保留公开房 / 密码房与前端校验、输入房间码快速进房；
- 房间页选择今日任务自动带入「正在做什么」、开始正计时、成员区展示活动、全屏专注视图、刷新重连恢复活动与计时；
- 移动端底部 3 Tab、移动端房间三 Tab（计时 / 聊天 / 房间）、结束计时回到就绪；
- 全程无未捕获异常、无 `console.error`。

---

## 安全与边界

- 生产环境弱 / 默认 `JWT_SECRET` 拒绝启动；支持 `REGISTER_CODE` 注册邀请码。
- 登录 30 次 / 15 分钟 / IP、注册 10 次 / 小时 / IP 内存限流；放在反向代理后设置 `TRUST_PROXY=1`。
- 已知边界：计时器状态在单进程内存，重启服务会清空中进行中的计时（已结算记录已落库）；聊天仅支持文字；私聊为简单 1v1，不做群聊 / 图片 / 撤回；好友申请和邀请不做推送通知；不做公网多租户与高并发承诺。
- 生产依赖已完成安全升级：Express 4.22.3、Socket.IO / Client 4.8.3、Axios 1.23.0、React Router 7.18.8；客户端与服务端 `npm audit` 均为 0 vulnerabilities。
- `.gitignore` 已排除本地数据库、备份、`.env`、截图临时产物等；`demo-studyroom.db` 也不入库。

---

## 更新记录

### v5.0.1（2026-12-23）最终复核与安全更新

- **依赖安全**：服务端 Express 升级至 4.22.3、Socket.IO 至 4.8.3，并更新 `body-parser / qs / proxy-addr / ws` 等传递依赖；前端 Axios 升级至 1.23.0、Socket.IO Client 至 4.8.3、React Router 升级至 7.18.8。两端 `npm audit` 均为 0 vulnerabilities。
- **复核修正**：修复正计时暂停后直接结束仍补记暂停间隔的问题；修复专注中切换任务会把整段时长归到最后一个任务的问题，现按切换点拆分专注记录。目标 / 任务标题输入长度与服务端统一为 40 字；好友搜索输入限制与注册昵称上限统一为 20 字；viewport 增加 `viewport-fit=cover`，让 iOS 安全区变量实际生效；修正 Web Share 主动取消行为的文档口径。
- **回归验证**：新增 20 字合法昵称精确搜索、暂停后直接结束不计暂停间隔、切换任务分别结算两段时长共 3 项断言，服务端 130 项全部通过；React Router 7 下补充 Landing、登录、主页计划、好友 Link 导航、邀请深链、房间码进房、移动端底部导航共 8 项浏览器复核，全部通过且无运行时异常 / `console.error`；前端 155 modules 构建通过。

### v5.0（2026-12-22）好友、计划与移动端大版本

- **好友系统**：好友码 / 完整昵称精确搜索、申请备注、同意 / 拒绝 / 撤回 / 重发、双向申请自动通过、删除、拉黑与解除、在线状态与所在房间、好友列表未读数；新增 `friendships / user_blocks / private_messages` 表。
- **1v1 私聊**：仅好友可聊，HTTP 发送 + Socket `private:message` 实时推送；支持未读与已读。
- **房间码与邀请**：只保留公开房 / 密码房（密码房必须设置 ≥3 位密码）；生成 6 位房间码，支持大厅输入房间码加入与房主重置；房主专属免密邀请链接可复制 / 重置；所有成员可向好友发定向邀请，密码房仅房主邀请 / 邀请链接免密，非房主邀请接受时需输入房间密码，邀请 7 天有效；新增 `room_invites` 表。
- **三层学习计划**：长期目标 → 阶段目标 → 每日任务；自动进度 + 手动进度兜底；今天 / 明天 / 逾期任务分组；今日未完成一键顺延；任务专注时长回写；新增 `goals / tasks` 表；计划仅自己可见。
- **专注增强**：计时器支持绑定今日任务、自由填写「正在做什么」（≤40 字）、随时切换同屋可见 / 仅显示专注中、专注中实时修改、刷新重连恢复、下次默认沿用上次内容；写入 `focus_sessions`；成员列表展示可见活动；新增 `timer:activity` / `timer:activityUpdated` / `member:activity` / `private:message` / `room:invite` 等实时事件。
- **统计增强**：dashboard 返回本周科目专注占比 `subjectStats`；最近记录与任务专注时长联动；周报支持 Web Share（降级下载 PNG）。
- **移动端重构**：底部 3 Tab（主页 / 大厅 / 好友）；房间页移动端顶部紧凑栏 + 上半屏固定计时器 / 正在做什么 + 下半屏 3 Tab（计时 / 聊天带未读 / 房间）；统计四卡在窄屏改为纵向排布避免数值省略；安全区与触摸滚动优化；专注时接入 Screen Wake Lock（能力检测降级）。
- **演示数据与测试**：`seed-demo.js` 升级为 9 个演示账号、6 间房、好友 / 申请 / 黑名单 / 私聊 / 邀请 / 三层计划 / 科目记录；`smoke.test.js` 扩展到 130 项断言并全部通过；前端构建通过（155 modules）。
- **部署与文档**：新增 `render.yaml` 与 `docs/deploy-render.md`（Blueprint 一键部署、环境变量、免费休眠 / 临时盘说明与付费持久盘步骤）；Dockerfile 补齐 `server/utils` 目录拷贝；README 与截图更新到 v5。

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

- 更多学习计划视图：周计划拖拽排期、任务番茄钟预计时长估算、月度完成率趋势。
- 好友动态：只展示「完成某个任务」等脱敏动态，进一步保护隐私。
- 更多统计视图：专注时段分布、周报对比、按长期目标汇总投入时间。
- 若需要多实例部署：将内存计时器与 Socket 映射迁移到 Redis，并引入消息队列；Render 付费持久盘或 Turso 承载生产数据。
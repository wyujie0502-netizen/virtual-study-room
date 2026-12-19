# 📚 虚拟自习室 / 专注空间

线上陪伴式专注学习平台 — 支持多人在线自习、番茄钟计时、状态实时同步、专注数据统计与排行榜。

基于《虚拟自习室》软件需求文档 V2.0 完成的全栈项目。

---

## 🚀 快速启动

### 环境要求

- **Node.js** >= 18.x
- **npm** >= 9.x

### 1. 安装依赖

```bash
cd virtual-study-room

# 安装所有依赖（服务端 + 客户端）
cd server && npm install && cd ../client && npm install && cd ..
```

### 2. 启动项目

**方式一：分别启动两个终端**

```bash
# 终端 1 — 启动后端服务（端口 3001）
cd server
npm run dev

# 终端 2 — 启动前端开发服务器（端口 5173）
cd client
npm run dev
```

**方式二：一键启动（根目录已声明 concurrently）**

```bash
cd virtual-study-room
npm install
npm run dev
```

### 3. 访问应用

浏览器打开 **http://localhost:5173**

---

## 📂 项目结构

```
virtual-study-room/
├── package.json                 # 根配置
├── README.md                    # 本文档
├── server/                      # 后端服务
│   ├── package.json
│   ├── index.js                 # 入口：Express + Socket.io
│   ├── db.js                    # 数据库（@libsql/client）+ 查询封装 + 房间脱敏
│   ├── studyroom.db             # 本地 SQLite 数据库文件（自动生成）
│   ├── middleware/
│   │   └── auth.js              # JWT 认证中间件（HTTP + Socket）
│   ├── routes/
│   │   ├── auth.js              # 注册 / 登录 / 获取用户
│   │   ├── rooms.js             # 房间 CRUD / 加入 / 离开
│   │   ├── stats.js             # 个人统计 / 排行榜（北京时间自然日口径）
│   │   └── admin.js             # 管理员接口（房间/用户管理）
│   └── socket/
│       └── handlers.js          # WebSocket 事件处理
└── client/                      # 前端应用
    ├── package.json
    ├── index.html
    ├── vite.config.js           # Vite 配置（含 API 代理）
    ├── tailwind.config.js       # Tailwind CSS 配置
    ├── postcss.config.js
    └── src/
        ├── main.jsx             # React 入口
        ├── App.jsx              # 路由 + 认证守卫
        ├── index.css            # Tailwind + 全局样式
        ├── context/
        │   ├── AuthContext.jsx  # 用户认证上下文
        │   └── SocketContext.jsx # Socket 连接上下文
        ├── services/
        │   └── api.js           # Axios 实例（自动附带 Token）
        ├── utils/
        │   └── sounds.js        # 白噪音播放器（Web Audio API）
        ├── pages/
        │   ├── LoginPage.jsx    # 登录页
        │   ├── RegisterPage.jsx # 注册页
        │   ├── LobbyPage.jsx    # 房间大厅
        │   └── RoomPage.jsx     # 自习房间（核心页面）
        └── components/
            ├── Timer.jsx        # 番茄钟（进度环 + 按钮）
            ├── MemberList.jsx   # 成员列表（头像 + 状态）
            ├── ChatBox.jsx      # 聊天框（禁言逻辑）
            ├── Leaderboard.jsx  # 排行榜
            └── WhiteNoise.jsx   # 白噪音面板
```

---

## ✨ 已实现功能清单

| 需求 ID | 功能 | 状态 |
|---------|------|------|
| REQ-USER-001 | 昵称 + 密码注册 | ✅ |
| REQ-USER-002 | 昵称 + 密码登录 | ✅ |
| REQ-ROOM-001 | 创建公开房间 | ✅ |
| REQ-ROOM-002 | 创建私密房间（仅创建者可见） | ✅ |
| REQ-ROOM-003 | 加入公开房间 | ✅ |
| REQ-ROOM-004 | 房间人数上限 8 人 | ✅ |
| REQ-ROOM-005 | 展示成员头像、昵称、状态 | ✅ |
| REQ-STATE-001 | 三种状态：专注中 / 休息中 / 离线 | ✅ |
| REQ-STATE-002 | 用户主动退出 → 离线 | ✅ |
| REQ-STATE-003 | 断网 > 5 秒 → 离线 | ✅ |
| REQ-TIMER-001 | 全局统一番茄钟（25 分钟专注 + 5 分钟休息） | ✅ |
| REQ-TIMER-002 | 任意用户可启动番茄钟 | ✅ |
| REQ-TIMER-003 | 专注中禁止聊天（输入框置灰） | ✅ |
| REQ-TIMER-004 | 休息中允许发送文字消息 | ✅ |
| REQ-SYNC-001 | 状态同步延迟 ≤ 1 秒 | ✅ |
| REQ-SYNC-002 | 房间全局视图一致 | ✅ |
| REQ-SYNC-003 | 断网重连自动恢复状态 | ✅ |
| REQ-DATA-001 | 记录有效专注时长（在线才算） | ✅ |
| REQ-DATA-002 | 提供个人专注统计 | ✅ |
| REQ-DATA-003 | 房间排行榜每 10 秒刷新 | ✅ |
| REQ-AUDIO-001 | 白噪音开关 | ✅ |
| REQ-AUDIO-002 | 支持雨声、森林、咖啡厅三种音效 | ✅ |
| REQ-AUDIO-003 | 白噪音仅本地播放，不同步房间 | ✅ |
| REQ-AUDIO-004 | 退出房间自动停止播放 | ✅ |
| REQ-AUDIO-005 | 支持音量调节 | ✅ |

---

## 🔧 技术栈

| 层级 | 技术 |
|------|------|
| 前端框架 | React 18 + React Router 6 |
| 样式 | Tailwind CSS 3 |
| 构建工具 | Vite 6 |
| 后端框架 | Express 4 |
| 实时通信 | Socket.io 4 |
| 数据库 | SQLite（@libsql/client，本地 file: / Turso 云） |
| 认证 | JWT + bcryptjs |
| 白噪音 | Web Audio API（无需外部音频文件） |

---

## 📝 设计说明

### 断线与重连机制

- 断线检测使用 Socket.IO 协议层心跳（Engine.IO ping/pong）：服务端 `pingInterval = 5s`、`pingTimeout = 5s`，断网/关闭页面后约 5~10 秒内触发 `disconnect` 并标记离线；由服务端发起，不受浏览器后台标签页定时器节流影响
- 同一账号允许多个标签页/设备同时在线（`userSockets` 存 `socketId` 集合），只有最后一个连接断开才标记离线
- 客户端 Socket.io 自动重连；重连后发送 `room:reconnect` 恢复完整状态（刷新页面走 `room:join`，专注期同样保留「专注中」状态与专注会话）
- 重连不补计离线期间的专注时长（符合需求 REQ-SYNC-003）

### 番茄钟

- 全局统一：一个房间只有一个计时器
- 任意用户可启动：番茄钟（专注 5–60 分钟 / 休息 1–30 分钟，默认 25+5）、倒计时（1–120 分钟）、正计时；番茄钟/倒计时仅启动者可取消，正计时任意成员可结束
- 专注期：强制禁言（前后端双校验），所有在线成员自动切换为「专注中」
- 休息期：禁言解除，成员切换为「休息中」
- 番茄钟为空闲 (idle) 时，用户可手动切换状态

### 白噪音

- 使用 Web Audio API 实时合成（白/粉/棕噪声 buffer + 滤波器 + 随机雨滴/鸟鸣/杯碟音 + LFO 调制），无需外部音频文件
- 纯本地播放，状态不通过服务端同步
- 退出房间自动停止播放

### 数据持久化

- 默认使用本地 SQLite 文件 `server/studyroom.db`（自动创建）；设置环境变量 `LIBSQL_URL`（+ `LIBSQL_AUTH_TOKEN`）可切换到 Turso 云数据库
- 专注会话（focus_sessions）记录每次有效专注时段（≥10 秒才落库）
- 统计与连续天数统一按北京时间（UTC+8）自然日划分
- 排行榜基于该房间成员的累计专注秒数排序

---

## 🎯 使用流程

1. **注册** → 输入昵称和密码创建账户
2. **登录** → 进入房间大厅
3. **创建房间** → 可选择公开或私密
4. **加入房间** → 点击任意公开房间进入
5. **开始番茄钟** → 点击"开始 25 分钟专注"
6. **休息聊天** → 番茄钟结束后进入 5 分钟休息期，可发消息
7. **查看统计** → 点击"我的统计"查看累计专注时长
8. **白噪音** → 点击"白噪音"按钮选择背景音

---

## ⚠️ 注意事项

- 本项目为学习/演示用途，生产环境部署需额外配置：
  - 使用环境变量管理 JWT_SECRET
  - 使用 PostgreSQL 等生产级数据库
  - 添加 HTTPS 支持
  - 添加输入限流和防刷机制
- 无密码私密房间仅创建者可见；有密码的私密房间所有登录用户可见、凭密码加入（不支持定向邀请机制）
- 房间人数上限 8 人；计时参数在服务端有钳制范围
- 仅支持文字消息，不支持图片/文件

---

## 🛠 更新记录

### v2（2026-12-19）缺陷修复

- 修复 `RoomPage` 的 socket effect 依赖 `room` 对象导致反复发送 `room:join` 的问题；清理监听改为按具名函数逐个 `off`
- 修复 React StrictMode 开发态进房误发 `room:leave` 的问题（离开改为「真实卸载时延迟一个宏任务发送」）
- 修复连续学习天数 `streak` 恒为 0 的时区 bug：统计统一按北京时间（UTC+8）自然日
- 修复接口/广播泄露 `password_hash`：查询改为列白名单 + `toPublicRoom` 统一脱敏，只返回 `has_password`
- 移除应用层 2s 心跳与 5s 超时（后台标签页被节流易误判），改用 Socket.IO 协议层 ping/pong（pingInterval/pingTimeout 均 5s）；同账号多标签页用 `Set` 管理连接，最后一个连接断开才离线
- 刷新/重进房间时若计时器处于专注期，保留「专注中」状态并复用原专注会话（不再被重置为休息中）
- 加入房间先判断「已是成员」再判断满员；容量检查与插入合并为单条 SQL，避免并发超员
- 删除房间的 4 条 DELETE 合并为 libsql `batch` 事务；删除死代码 `StatsPage.jsx`；新增 `concurrently` 依赖；`start.bat` 每次启动重新构建前端

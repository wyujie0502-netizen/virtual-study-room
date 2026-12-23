# 虚拟自习室（virtual-study-room）项目交接文档

> **用途**：给下一个接手本项目的 Agent 的自包含交接说明。
>
> **交接日期**：2026-12-23
>
> **代码基线**：`main` @ `98e442c`（v5.0.1 最终复核）
>
> **说明**：本文件是一个独立文档提交；如果当前 `HEAD` 晚于 `98e442c`，通常只多了本交接文档和 README 入口链接，代码基线仍以 `98e442c` 为准。接手前请以 `git log`、`git status` 的实际结果再确认一次。

---

## 0. 30 秒接手

- **项目是什么**：面向备考学生的全栈线上自习室。每个人有独立的番茄钟 / 正计时 / 倒计时，房间只提供安静陪伴，不是统一上下课的教室。
- **项目定位**：用户的个人作品集 / 复试展示项目，同时可自用或给朋友试用；不是高并发商业产品，不追求微服务与多实例。
- **仓库位置**：`D:\virtual-study-room`
- **GitHub**：`https://github.com/wyujie0502-netizen/virtual-study-room`，分支 `main`
- **当前状态**：v5.0 + v5.0.1 已完成并推送；工作区干净；演示服务当前运行在 `http://localhost:3001`，`/api/health` 返回 `{"status":"ok","db":true,...}`。
- **验证口径**：服务端 `npm test` 130/130 通过；前端 `npm run build` 通过（155 modules）；React Router 7 下 8 项无头 Chrome 复核通过；根目录 / 服务端 / 客户端 `npm audit` 均为 0 vulnerabilities。
- **最重要未完成项**：Render 仅完成 `render.yaml` 和部署文档，**尚未真正部署到公网**，需要用户账号操作。
- **先读顺序**：
  1. `D:\virtual-study-room\HANDOFF.md`（本文件）
  2. `D:\virtual-study-room\README.md`（完整功能、截图、测试、设计说明）
  3. `D:\Obsidian Vault\02-Projects\虚拟自习室\24-复试-虚拟自习室代码导读.md`（原理、数据流、复试问答）
  4. `D:\virtual-study-room\docs\deploy-render.md`（公网部署）
  5. `D:\Obsidian Vault\02-Projects\零壹TMS\23-简历-零壹TMS简历素材（阿伟学长方法）.md`（简历素材中的自习室章节，注意该文件同时包含零壹 TMS 内容）

---

## 1. 用户意图与不可偏离的产品约束

这些约束来自用户多轮明确确认，后续优化不要改反方向：

1. **自习室是「各自学习 + 氛围陪伴」，不是统一课堂**
   - 每个人必须有自己独立的一套计时，状态只由自己的计时决定；
   - 不要恢复「全房统一倒计时」或「专注期全员禁言」。

2. **勿扰模式由个人决定**
   - 类似微信勿扰：开启后不提示、不自动展开消息，但用户仍可主动展开查看聊天和成员信息；
   - 勿扰是本地偏好（`localStorage`），不是把消息屏蔽或禁止别人发言。

3. **房间类型只保留两种：公开房 / 密码房**
   - 不要新增「仅邀请房」这一房型。
   - 邀请只是进入房间的一种特殊方式：
     - 公开房：好友定向邀请接受即进入；
     - 密码房：**只有当前房主发出的定向邀请 / 房主邀请链接**免密；
     - 非房主发出的定向邀请，接受时仍需输入房间密码；
     - 所有成员都可以向好友发定向邀请（7 天有效）。
   - 房间码是 6 位、易混淆字符避让；房主可重置房间码和邀请链接，旧值立即失效。

4. **好友要做全套，虽然用户不打算长期运营**
   - 好友码 / 完整昵称精确搜索、申请备注、同意 / 拒绝 / 撤回 / 重发、双向申请自动通过、删除、拉黑 / 解除、在线状态与所在房间、未读私聊；
   - 1v1 私聊仅好友可聊，拉黑后双向禁止；不做群聊、图片、撤回。
   - 用户做这个项目有「展示 / 炫耀」性质，不要因为使用人数少而省功能，但也不要扩展到高并发 SaaS。

5. **三层学习计划是个人主页能力**
   - 长期目标 → 阶段目标 → 每日任务；
   - 计划只自己可见，好友列表也不能泄露计划内容；
   - 长期进度自动取关联阶段平均；阶段有任务时按完成数 / 总数，无任务时用手动进度兜底；
   - 今日未完成可一键顺延到明天。

6. **专注时要能展示「正在做什么」**
   - 可绑定今日任务，也可自由填写（≤40 字）；
   - 可随时切换「同屋可见 / 仅显示专注中」；
   - 暂停 / 休息时不展示具体内容；
   - 专注中切换任务要按切换点拆成两段 `focus_sessions`，不能把整段时长归到最后一个任务。

7. **移动端优先**
   - 用户判断实际使用以手机为主，因此移动端布局、触摸操作、安全区、底部导航和房间页上下分屏都重要；
   - 桌面端也要保持三栏布局与完整功能；
   - 继续保持「可安装 PWA、Wake Lock 降级、Web Share 降级 PNG」的能力检测思路。

8. **部署路线**
   - 用户明确「还是弄一下 Render 吧」，因为外地朋友没有公网地址无法访问；
   - 只做单进程 SQLite + Render 即可，不需要 Redis / 微服务 / 消息队列；
   - 但当前 Render 还没实际部署，不能把本地通过写成线上已验证。

9. **协作方式**
   - 用户喜欢先讨论方案、确认边界再开工；大范围新功能先问清楚，不要擅自改产品方向；
   - 技术细节要逐一核实，不确定就明确标注；
   - 回复尽量简短直接，文件位置给完整绝对路径；
   - 任务产生的临时文件默认清理，不保留一次性脚本；
   - 之前已明确授权：复核检查通过后可直接 commit / push，无需逐次询问；但这不代表可以跳过测试或擅自扩大需求。

---

## 2. 当前状态（截至 2026-12-23）

| 项目 | 状态 |
| --- | --- |
| 当前版本 | v5.0 + v5.0.1 最终复核补丁 |
| 最新代码提交 | `98e442c97383e0ab79bb95837e98c4b4c1fb46ff`（`fix: audit dependencies and correct focus session timing`） |
| 远端同步 | 本地 `main` 与 `origin/main` 一致 |
| 工作区 | 交接前干净；本文件与 README 入口链接会形成新的文档提交 |
| 服务端测试 | `D:\virtual-study-room\server\test\smoke.test.js`：130 项通过，0 失败 |
| 前端构建 | 155 modules；JS `client/dist/assets/index-oTgjImfD.js` 约 522.58 kB（gzip 156.72 kB）；Vite 只有单 chunk >500 kB 的非阻塞警告 |
| 依赖审计 | 根目录、服务端、客户端均 0 vulnerabilities（必须用官方 registry，见 §3） |
| 浏览器复核 | React Router 7 下 8 项通过，0 运行时异常 / `console.error` |
| 演示服务 | 当前运行在 3001 端口，`/api/health` 健康；命令行为 `npm run demo` 启动的子进程 |
| 真实数据库 | 当前不存在 `D:\virtual-study-room\server\studyroom.db`；只有被 Git 忽略的演示库 `D:\virtual-study-room\server\demo-studyroom.db`（110,592 字节） |
| 临时文件 | 本轮复核用的 `v5-review-e2e.js`、Chrome 临时 profile 均已删除；当前没有遗留复核脚本 |
| Render | 仅完成 `D:\virtual-study-room\render.yaml` 与 `D:\virtual-study-room\docs\deploy-render.md`，**未实际公网部署** |
| Docker / Linux | 已有 Dockerfile、docker-compose、部署文档；历史上做过构建/部署验证，本轮复核未重跑 Docker build |

> 演示服务进程 PID 在交接时约为父进程 `23320`、子服务 `37920`，但重启电脑或重启服务后会变化；判断状态请以 `http://127.0.0.1:3001/api/health` 和端口占用为准。

---

## 3. 启动、测试与验证命令

本机 Node 不在默认 PATH 时，先执行：

```powershell
$env:PATH = "D:\app\node;$env:PATH"
```

实测环境：Node `v22.23.2`，npm `10.9.8`；要求 Node ≥ 18、npm ≥ 9。

### 3.1 演示模式（推荐，不改真实数据库）

```powershell
Set-Location D:\virtual-study-room
npm run seed:demo
npm run demo
```

- 打开 `http://localhost:3001`
- 演示库是 `D:\virtual-study-room\server\demo-studyroom.db`，每次 `npm run seed:demo` 会重建，日期相对「今天（北京时间）」生成；
- `seed-demo.js` 会拒绝文件名不含 `demo` 的数据库路径，正常不会碰真实库；
- 演示账号统一密码：`demo123456`；
- 管理员账号：`小满`（好友码 `XM7K2P`）；
- 常用演示房间：公开房「考研冲刺 · 408」房间码 `KY4Z8C`；密码房「安静写代码」房间码 `AJ6D9P`，密码 `demo1234`；密码房「早八冲刺」房间码 `BZ8Y4H`，密码 `demo1234`；
- 完整账号 / 房间表见 `D:\virtual-study-room\README.md` 的「快速体验」章节。

> 建议先停止正在运行的演示服务再重新 seed，避免 Windows 上 SQLite 文件被占用。当前 3001 端口的服务是上一轮收尾时重新 seed 后启动的。

### 3.2 开发模式

```powershell
Set-Location D:\virtual-study-room
npm run dev
```

- 前端 Vite：`http://localhost:5173`，`/api` 与 `/socket.io` 代理到 3001；
- 后端：3001 端口。

### 3.3 回归测试

```powershell
Set-Location D:\virtual-study-room\server
npm test
```

- `smoke.test.js` 会使用临时 SQLite、`PORT=3199` 启动子进程并自行关闭；
- 当前结果：**130 项通过，0 失败**；
- 测试包含 20 字昵称精确搜索、暂停直接结束、任务 A→B 分段结算等 v5.0.1 新增用例。

### 3.4 前端构建

```powershell
Set-Location D:\virtual-study-room\client
npm run build
```

### 3.5 依赖审计

`npmmirror` 不支持本项目所需的 npm audit endpoint（会返回 404 / NOT_IMPLEMENTED），必须用官方源：

```powershell
npm audit --registry=https://registry.npmjs.org
```

分别在以下三个目录执行并期望 0 vulnerabilities：

- `D:\virtual-study-room`
- `D:\virtual-study-room\server`
- `D:\virtual-study-room\client`

### 3.6 Git 操作

本机 Git 路径：

```powershell
& "C:\Program Files\Git\cmd\git.exe" status
```

此前该机器 fetch / push 需要代理 `http://127.0.0.1:7890`；如果直连成功则不需要。可先用单次命令尝试：

```powershell
& "C:\Program Files\Git\cmd\git.exe" -c http.proxy=http://127.0.0.1:7890 -c https.proxy=http://127.0.0.1:7890 fetch origin
```

改代码前先 fetch 并确认分支状态，这是用户既有要求。

---

## 4. 技术栈与架构

| 层级 | 选型 / 实测版本 |
| --- | --- |
| 前端 | React 18.3.1、React Router DOM 7.18.8、Tailwind CSS 3、Vite 6.4.6、Socket.IO Client 4.8.3、Axios 1.23.0 |
| 后端 | Node.js、Express 4.22.3、Socket.IO 4.8.3、helmet 9 |
| 数据库 | SQLite（`@libsql/client`，本地文件 / 可接 Turso / Docker 数据卷 / Render 容器盘） |
| 认证 | JWT（jsonwebtoken）+ bcryptjs |
| 实时通信 | Socket.IO（WebSocket 优先，Engine.IO 心跳 `pingInterval=5s`、`pingTimeout=5s`） |
| 浏览器能力 | Web Audio API、Screen Wake Lock（能力检测降级）、Web Share（不支持或失败时下载 PNG）、Service Worker / PWA |
| 部署 | Docker 多阶段构建、docker compose、Render Blueprint（`plan: free`） |

### 4.1 代码地图

| 位置 | 责任 |
| --- | --- |
| `D:\virtual-study-room\package.json` | 根脚本：`dev` / `seed:demo` / `demo` |
| `D:\virtual-study-room\server\index.js` | Express + Socket.IO 入口；安全校验；挂载路由；生产静态托管；优雅退出 |
| `D:\virtual-study-room\server\db.js` | 建表、预编译语句、北京时间口径、数据脱敏与查询封装 |
| `D:\virtual-study-room\server\socket\handlers.js` | 个人计时器状态机、活动可见性、房间成员、聊天、断线重连、排行榜广播 |
| `D:\virtual-study-room\server\routes\auth.js` | 注册配置、注册、登录、当前用户 |
| `D:\virtual-study-room\server\routes\rooms.js` | 房间列表 / 创建 / 进入 / 离开 / 删除、房间码、邀请链接、定向邀请 |
| `D:\virtual-study-room\server\routes\friends.js` | 好友搜索、申请流转、删除、拉黑、私聊消息与已读 |
| `D:\virtual-study-room\server\routes\invites.js` | 我的房间邀请列表、接受、拒绝 |
| `D:\virtual-study-room\server\routes\plans.js` | 三层计划：目标与任务的增删改、顺延 |
| `D:\virtual-study-room\server\routes\stats.js` | 个人统计、周报 dashboard、月历、目标、记录、房间榜 |
| `D:\virtual-study-room\server\routes\admin.js` | 管理员房间 / 用户管理与在线备份 |
| `D:\virtual-study-room\server\middleware\auth.js` | JWT 鉴权中间件 |
| `D:\virtual-study-room\server\middleware\rateLimit.js` | 登录 / 注册内存限流 |
| `D:\virtual-study-room\server\backup.js` | SQLite `VACUUM INTO` 在线备份、最近 7 份保留 |
| `D:\virtual-study-room\server\utils\codes.js` | 6 位好友码 / 房间码与邀请令牌生成 |
| `D:\virtual-study-room\server\utils\time.js` | 北京时间日期与统计口径 |
| `D:\virtual-study-room\server\utils\inviteView.js` | 邀请展示与密码房免密判断辅助 |
| `D:\virtual-study-room\server\scripts\seed-demo.js` | 重建演示数据（9 账号、6 房间、好友 / 私聊 / 邀请 / 计划 / 统计） |
| `D:\virtual-study-room\server\scripts\start-demo.js` | 使用 `demo-studyroom.db` 启动独立演示服务 |
| `D:\virtual-study-room\server\test\smoke.test.js` | 130 项 HTTP + Socket 回归测试 |
| `D:\virtual-study-room\client\src\App.jsx` | 前端路由与登录守卫 |
| `D:\virtual-study-room\client\src\pages\LandingPage.jsx` | 未登录首页 / 产品展示 |
| `D:\virtual-study-room\client\src\pages\HomePage.jsx` | 个人主页、统计、周报、计划入口 |
| `D:\virtual-study-room\client\src\pages\LobbyPage.jsx` | 自习大厅、房间码、房间管理 |
| `D:\virtual-study-room\client\src\pages\RoomPage.jsx` | 房间页、个人计时器、成员、聊天、全屏专注 |
| `D:\virtual-study-room\client\src\pages\FriendsPage.jsx` | 好友、私聊、房间邀请 |
| `D:\virtual-study-room\client\src\pages\InviteJoinPage.jsx` | 邀请链接 / 深链进房 |
| `D:\virtual-study-room\client\src\components\PlanPanel.jsx` | 三层计划 UI 与目标 / 任务弹窗 |
| `D:\virtual-study-room\client\src\components\Timer.jsx` | 计时器 UI、番茄钟 / 正计时 / 倒计时 |
| `D:\virtual-study-room\client\src\components\BottomNav.jsx` | 移动端底部 3 Tab |
| `D:\virtual-study-room\client\src\components\ChatBox.jsx` | 房间聊天与勿扰展示 |
| `D:\virtual-study-room\client\src\components\MemberList.jsx` | 成员状态与可见活动 |
| `D:\virtual-study-room\client\src\components\WhiteNoise.jsx` | Web Audio 白噪音 |
| `D:\virtual-study-room\client\src\context\AuthContext.jsx` | 登录态与 Token |
| `D:\virtual-study-room\client\src\context\SocketContext.jsx` | Socket 连接生命周期 |
| `D:\virtual-study-room\client\src\services\api.js` | Axios 实例与 Token 注入 |
| `D:\virtual-study-room\client\dist\` | 已提交的构建产物，服务端同源托管 |

### 4.2 数据库（12 张表）

在 `D:\virtual-study-room\server\db.js` 中建表：

- 用户与设置：`users`、`user_settings`
- 房间与房间内数据：`rooms`、`room_members`、`room_invites`、`chat_messages`
- 好友与私聊：`friendships`、`user_blocks`、`private_messages`
- 专注与计划：`focus_sessions`、`goals`、`tasks`

当前没有 `D:\virtual-study-room\server\studyroom.db`；演示库 `D:\virtual-study-room\server\demo-studyroom.db` 被 `.gitignore` 的 `*.db` 规则排除，不应提交。

### 4.3 HTTP 路由（7 个路由模块，53 个业务路由 + `/api/health`）

| 模块 | 前缀 | 路由数 | 主要职责 |
| --- | --- | --- | --- |
| `auth.js` | `/api/auth` | 4 | 配置、注册、登录、当前用户 |
| `rooms.js` | `/api/rooms` | 12 | 房间 CRUD、加入离开、房间码、邀请链接、定向邀请 |
| `friends.js` | `/api/friends` | 13 | 好友、申请、拉黑、私聊 |
| `invites.js` | `/api/invites` | 3 | 房间邀请列表 / 接受 / 拒绝 |
| `plans.js` | `/api/plans` | 8 | 目标与任务 |
| `stats.js` | `/api/stats` | 7 | 统计、周报、月历、目标、记录、排行榜 |
| `admin.js` | `/api/admin` | 6 | 管理员房间 / 用户 / 备份 |
| `index.js` | `/api/health` | 1 | 健康检查 |

### 4.4 Socket 客户端事件（11 个）

在 `D:\virtual-study-room\server\socket\handlers.js` 中监听：

`room:join`、`room:leave`、`timer:start`、`timer:pause`、`timer:resume`、`timer:stop`、`timer:cancel`、`timer:activity`、`chat:message`、`disconnect`、`room:reconnect`

主要下行事件：`room:state`、`rooms:changed`、`members:update`、`member:status`、`member:activity`、`chat:message`、`timer:started` / `timer:tick` / `timer:phaseChange` / `timer:cancelled` / `timer:activityUpdated`、`private:message`、`room:invite` 等。

### 4.5 前端路由

在 `D:\virtual-study-room\client\src\App.jsx` 中：

`/`（Landing）、`/login`、`/register`、`/home`、`/lobby`、`/friends`、`/invite/:token`、`/room/:roomId`，未知路径回到 `/`。

---

## 5. 核心实现细节与容易踩的坑

### 5.1 计时器

- 状态：`idle / focusing / resting / paused`；
- 暂停记录 `pausedPhase` 与 `pausedReason`（`user` 手动暂停 / `offline` 断线暂停）；
- 计时器快照只单播给 `user:${userId}`（本人及其多标签页），同房间其他人只收到状态徽标与「正在做什么」的可见结果，不会看到你的倒计时；
- 每段专注 ≥10 秒才落库 `focus_sessions`；
- 断线时暂停计时，重连 / 刷新后恢复；离线期间不计时；
- 服务重启会清空内存里的进行中计时（已结算记录仍在数据库），这是单进程设计的已知边界；
- 不要改回全房统一计时。

### 5.2 暂停与任务切换的结算规则（v5.0.1 修复）

- `endFocusSession` 在 `timer.phase === 'paused'` 时只结算 `accumulated`，不再补算 `now - lastTickAt`，因此暂停等待时间不会写入专注记录；
- `timer:activity` 检测到任务 ID 实际变化时：
  1. 先校验新任务属于本人；
  2. 按旧任务 / 旧活动结算当前分段；
  3. 更新任务与活动；
  4. 从切换时刻开启新分段；
- 暂停中切换也遵循 paused 结算规则，不会把暂停间隔计入新分段；
- 修改「正在做什么」文字注意：手动修改标题会解除任务关联（只有标题与任务一致时才绑定），这是 UI 的显式语义，不是 bug。

### 5.3 房间与邀请

- 房间上限 8 人；只有公开房 / 密码房；
- 密码房必须设置 ≥3 位密码；
- 6 位房间码：生成、查询、房主重置（旧码立即失效）；
- 房主 `room:state` 带 `invite_token`，非房主不下发；
- 房主免密邀请链接可复制 / 重置，旧链接 404；
- 定向邀请 7 天有效；公开房邀请接受即加入；密码房只有房主发出的邀请免密，非房主邀请接受时仍需房间密码；
- 空房清理是归档软删除，必须保留个人专注记录（历史 bug，已在测试中覆盖）。

### 5.4 计划进度与隐私

- 长期目标进度：取关联阶段目标的平均；没有关联阶段时使用手动进度兜底；
- 阶段目标：有任务时按 `完成数 / 总数`，无任务时使用手动进度兜底；
- 今日未完成任务一键顺延只移动未完成项；
- 所有计划接口按当前登录 `userId` 隔离，仅本人可见；
- 目标 / 任务标题长度上限 40 字，前端 `maxLength` 必须与服务端保持一致。

### 5.5 隐私、好友与活动

- 好友搜索只支持 6 位好友码或完整昵称精确匹配，不做模糊搜索；
- 昵称上限 20 字，前端搜索输入 `maxLength` 应与注册上限一致；
- 好友列表只显示是否在线 / 所在房间，不泄露活动与计划；
- 同屋成员只有在目标成员「专注中且 `activity_visible` 开启」时才能看到具体活动；暂停 / 休息 / 切到仅专注中时成员侧 activity 为 `null`；
- 1v1 私聊仅好友可发，拉黑后双向禁止；私聊实时事件只推接收方。

### 5.6 安全与运行配置

- 生产环境（`NODE_ENV=production`）弱 / 默认 / 空 `JWT_SECRET` 会拒绝启动；要求 ≥16 位随机串；
- `REGISTER_CODE` 控制注册邀请码，留空则任何人可注册；
- 登录 / 注册内存限流；反向代理后设置 `TRUST_PROXY=1`；
- helmet 安全头、请求体 100kb 上限、密码最少 6 位；
- 接口脱敏：不返回 `password_hash`，不向非房主返回 `invite_token`；
- `.env` 与 `*.db` 已被 `D:\virtual-study-room\.gitignore` 排除，不要提交真实密钥或数据库。

### 5.7 前端 / UI 注意事项

- `client/index.html` 已加 `viewport-fit=cover`，否则 iOS 上 `env(safe-area-inset-bottom)` 可能为 0；
- `PlanPanel.jsx` 目标 / 任务标题 `maxLength=40`；
- `FriendsPage.jsx` 好友搜索输入 `maxLength=20`；
- 周报 Web Share：不支持或分享失败时下载 PNG；用户主动取消系统分享时不自动再下载一张图（README 已修正为该口径）；
- React Router 已升到 7.18.8，仍使用 React 18 + 现有声明式 `<Routes>/<Route>` API；不要因为旧教程回退到 6.x；
- 单 JS chunk 目前超过 500 kB，构建成功但 Vite 有提示，后续可做路由懒加载 / 手动分包。

---

## 6. 本轮最终复核做了什么（v5.0.1）

对应提交：`98e442c`（`fix: audit dependencies and correct focus session timing`）

| 问题 | 修复 | 影响 / 验证 |
| --- | --- | --- |
| 暂停正计时后直接结束，把暂停等待时间也算进专注时长 | `D:\virtual-study-room\server\socket\handlers.js` 的 `endFocusSession` 对 `paused` 阶段不再补算 `now - lastTickAt` | 暂停等待不计入落库时长；新增真实 Socket 测试（约 11 秒 running + 3.5 秒暂停，落库 10–13 秒） |
| 专注中从任务 A 切到 B，整段时长都归到 B | `timer:activity` 检测任务 ID 变化，先结算旧任务分段，再从切换时刻开启新任务分段 | A、B 各自生成独立 `focus_sessions`；新增真实 Socket 测试（A 约 11 秒 + B 约 11 秒，两条记录各 10–13 秒） |
| 目标 / 任务输入长度前后端不一致 | `PlanPanel.jsx` 两处 `maxLength` 从 60/80 统一为 40 | 与后端 40 字限制一致，避免提交后才报错 |
| 好友搜索长度与注册昵称上限不一致 | `FriendsPage.jsx` 添加 `maxLength={20}`；新增 20 字合法昵称精确搜索测试 | 后端原本没有 12 字限制，未改 `friends.js` |
| iOS 安全区变量可能为 0 | `client/index.html` viewport 增加 `viewport-fit=cover` | 让底部安全区 CSS 生效；真实 iOS 设备仍建议手测 |
| 依赖漏洞 | 服务端升级 Express 4.22.3、Socket.IO 4.8.3 及传递依赖；客户端升级 Axios 1.23.0、Socket.IO Client 4.8.3、React Router DOM 7.18.8 | 根目录 / 服务端 / 客户端官方源 audit 均 0 |
| README 对 Web Share 取消行为描述不准确 | 只改文档口径，不改代码 | 主动取消不下载，失败才降级 PNG |
| 演示环境被复核操作污染 | 清理临时脚本 / Chrome profile，重新 `npm run seed:demo` 并重启 3001 演示服务 | 当前演示库为干净初始状态 |

**本轮最终验证结果：**

- 服务端：`node --check socket/handlers.js` 通过；`npm test` → **130 项通过，0 失败**
- 客户端：`npm run build` → **155 modules，构建通过**；JS `index-oTgjImfD.js` 522.58 kB（gzip 156.72 kB），有非阻塞 chunk 警告
- 浏览器复核：React Router 7 下 **8/8 PASS**，覆盖 Landing、登录回主页、三层计划、主页到好友页 Link 导航、邀请深链、房间码进房、移动端底部导航、运行时异常检查；0 运行时异常 / 0 `console.error`
- 审计：根目录 / 服务端 / 客户端均为 `found 0 vulnerabilities`
- Git：`a422013..98e442c main -> main` 已推送；本地与远端一致
- 历史口径：v5 初版另有无头 Chrome 桌面 + 390×844 移动端 E2E 31 条通过，并产出 `D:\virtual-study-room\docs\screenshots\` 下 11 张截图；本轮复核未重拍截图

---

## 7. 已验证与未验证边界

### 已验证

- 本地演示服务：`http://127.0.0.1:3001/api/health` 返回 `status: ok`、`db: true`
- 上述 130 项服务端 HTTP + Socket 回归测试
- 前端生产构建
- 两端及根目录 `npm audit` 官方源审计
- React Router 7 下 8 项无头 Chrome 页面/导航复核
- 演示库可重建、演示账号与房间码可用
- 历史上 Docker / Linux 部署文档与构建已验证（本轮未重新执行 Docker 构建）

### 未验证 / 已知边界（不要在简历或汇报中说成已完成）

1. **Render 未实际部署**
   - 需要用户登录 Render，使用 Blueprint 选择 GitHub 仓库 `wyujie0502-netizen/virtual-study-room`，填写 `REGISTER_CODE`；
   - 免费实例 15 分钟无访问休眠，冷启动约 30–60 秒；
   - 免费实例没有持久盘，重新部署 / 重启可能清空 SQLite 数据；
   - 持久化需要付费套餐 + Persistent Disk（挂载 `/var/data`，修改 `LIBSQL_URL=file:/var/data/studyroom.db`、`BACKUP_DIR=/var/data/backups`），或使用 Turso；
   - 公网访问、WebSocket、管理员备份下载都还没在真实 Render 上验收。

2. **移动端真机能力未逐一验收**
   - 390×844 只是无头 Chrome 视口验证，不等于真实 iOS Safari / Android Chrome；
   - 需要真机确认：刘海 / 底部安全区、PWA 安装、Service Worker 离线壳、Screen Wake Lock、Web Share、系统字体与软键盘行为。

3. **单进程内存状态**
   - 计时器与 Socket 映射在主进程内存；不支持多实例；
   - 服务重启会清空进行中的计时，已结算的 `focus_sessions` 不受影响；
   - 不要承诺高并发、多租户、跨实例一致性。

4. **消息与通知边界**
   - 房间聊天和 1v1 私聊只支持文字；
   - 不做群聊、图片、撤回、离线推送通知；
   - 好友申请 / 房间邀请没有系统推送，只靠站内状态与红点；
   - 没有邮箱验证 / 找回密码流程（auth 路由只有 config/register/login/me）。

5. **Docker / Render 镜像构建**
   - `Dockerfile` 已补 `server/utils` 拷贝，历史验证过；本轮没有重新跑 `docker compose up --build`，上线前建议再验证一次容器构建。

6. **依赖审计环境**
   - 必须使用 `https://registry.npmjs.org`；`npmmirror` 的 audit endpoint 不可用，不要因此误判为「0 漏洞」或「审计失败」。

7. **前端构建体积**
   - 主 JS 约 522.58 kB，构建有 chunk 大小警告；不影响运行，但可作为复试优化话题。

---

## 8. 下一步优先级（与用户确认后再扩大范围）

### P0：真正上线 Render（用户明确要做）

1. 确认最新代码已推送 `origin/main`（当前 `98e442c` 加上本交接文档提交）；
2. 按 `D:\virtual-study-room\docs\deploy-render.md`：
   - Render → New → Blueprint → 选择 `wyujie0502-netizen/virtual-study-room`；
   - 填写 `REGISTER_CODE`（用户决定是否启用）；
   - `JWT_SECRET` 由 `generateValue: true` 生成；
   - 等服务构建完成，访问 `https://<service-name>.onrender.com`；
3. 部署后验收：
   - `/api/health`；
   - 注册 / 登录、首注册用户成为管理员；
   - 同一房间两个账号的 Socket 状态与「正在做什么」；
   - 房间码、公开房 / 密码房、房主邀请链接、非房主邀请需密码；
   - 好友、私聊、计划、计时结算；
   - 管理员备份；
4. 决定是否升级付费持久盘或使用 Turso；免费实例仅作演示。

### P1：作品集 / 体验打磨

1. **前端分包**：把页面级组件改为 `React.lazy` 或配置 `manualChunks`，消除 500 kB 警告并降低首屏体积；
2. **真机验收**：用 iPhone / Android 实际打开 3001 或 Render 地址，检查安全区、PWA、Wake Lock、Web Share、键盘遮挡；
3. **稳定 E2E 脚本**：本轮临时浏览器复核脚本已按用户习惯删除；若后续要长期回归，可把脚本整理为可复用测试（先和用户确认是否入库）；
4. **文档 / 简历口径**：Render 部署后把线上地址、真实截图和最终提交 hash 同步到 README、Obsidian 导读和简历素材；未部署前保持「配置完成，线上未验证」表述。

### P2：可选产品增强（不要擅自开工，先与用户讨论）

来自 `D:\virtual-study-room\README.md` 的后续方向，以及用户之前提到的「还想要什么」：

- 计划视图增强：周计划拖拽排期、按预计时长估算番茄钟数量、月度完成率趋势；
- 好友动态：仅展示「完成某个任务」等脱敏动态；
- 统计增强：专注时段分布、周报对比、按长期目标汇总投入时间；
- 多实例方案（只有在用户明确需要时才考虑）：Redis 迁移计时器 / Socket 映射、消息队列、Turso 或持久盘。

### 明确不要做

- 不要恢复全房统一计时 / 专注期全员禁言；
- 不要新增「仅邀请房」房型；
- 不要把勿扰模式改成服务端禁言；
- 不要为展示项目引入 Redis / 微服务 / 高并发架构，除非用户明确改需求；
- 不要在没有实际部署前声称 Render 已上线。

---

## 9. 关键文件绝对路径索引

### 仓库与文档

- `D:\virtual-study-room`
- `D:\virtual-study-room\HANDOFF.md`（本文件）
- `D:\virtual-study-room\README.md`
- `D:\virtual-study-room\docs\deploy-render.md`
- `D:\virtual-study-room\docs\deploy-linux.md`
- `D:\virtual-study-room\docs\screenshots\`（11 张桌面 / 移动端截图）
- `D:\virtual-study-room\render.yaml`
- `D:\virtual-study-room\Dockerfile`
- `D:\virtual-study-room\docker-compose.yml`
- `D:\virtual-study-room\.env.example`
- `D:\virtual-study-room\.gitignore`

### 服务端关键文件

- `D:\virtual-study-room\server\index.js`
- `D:\virtual-study-room\server\db.js`
- `D:\virtual-study-room\server\socket\handlers.js`
- `D:\virtual-study-room\server\routes\auth.js`
- `D:\virtual-study-room\server\routes\rooms.js`
- `D:\virtual-study-room\server\routes\friends.js`
- `D:\virtual-study-room\server\routes\invites.js`
- `D:\virtual-study-room\server\routes\plans.js`
- `D:\virtual-study-room\server\routes\stats.js`
- `D:\virtual-study-room\server\routes\admin.js`
- `D:\virtual-study-room\server\middleware\auth.js`
- `D:\virtual-study-room\server\middleware\rateLimit.js`
- `D:\virtual-study-room\server\backup.js`
- `D:\virtual-study-room\server\utils\codes.js`
- `D:\virtual-study-room\server\utils\time.js`
- `D:\virtual-study-room\server\utils\inviteView.js`
- `D:\virtual-study-room\server\scripts\seed-demo.js`
- `D:\virtual-study-room\server\scripts\start-demo.js`
- `D:\virtual-study-room\server\test\smoke.test.js`
- `D:\virtual-study-room\server\demo-studyroom.db`（演示库，Git 忽略；当前存在的本地数据）
- `D:\virtual-study-room\server\studyroom.db`（真实库默认路径；当前不存在，由 `start.bat` 首次启动时创建）

### 前端关键文件

- `D:\virtual-study-room\client\index.html`
- `D:\virtual-study-room\client\vite.config.js`
- `D:\virtual-study-room\client\src\App.jsx`
- `D:\virtual-study-room\client\src\pages\LandingPage.jsx`
- `D:\virtual-study-room\client\src\pages\HomePage.jsx`
- `D:\virtual-study-room\client\src\pages\LobbyPage.jsx`
- `D:\virtual-study-room\client\src\pages\RoomPage.jsx`
- `D:\virtual-study-room\client\src\pages\FriendsPage.jsx`
- `D:\virtual-study-room\client\src\pages\InviteJoinPage.jsx`
- `D:\virtual-study-room\client\src\components\PlanPanel.jsx`
- `D:\virtual-study-room\client\src\components\Timer.jsx`
- `D:\virtual-study-room\client\src\components\BottomNav.jsx`
- `D:\virtual-study-room\client\src\components\ChatBox.jsx`
- `D:\virtual-study-room\client\src\components\MemberList.jsx`
- `D:\virtual-study-room\client\src\components\WhiteNoise.jsx`
- `D:\virtual-study-room\client\src\context\AuthContext.jsx`
- `D:\virtual-study-room\client\src\context\SocketContext.jsx`
- `D:\virtual-study-room\client\src\services\api.js`
- `D:\virtual-study-room\client\src\utils\sounds.js`
- `D:\virtual-study-room\client\dist\`（已提交构建产物）

### 关联 Obsidian 笔记

- `D:\Obsidian Vault\02-Projects\虚拟自习室\24-复试-虚拟自习室代码导读.md`
  - 含架构、数据表、路由、Socket、计时状态机、Q3 暂停结算公式、最终复核章节 §19、130 项测试口径与 8 项 Router 7 复核；
  - 已更新到 155 modules、提交 `98e442c`。
- `D:\Obsidian Vault\02-Projects\零壹TMS\23-简历-零壹TMS简历素材（阿伟学长方法）.md`
  - 内含「虚拟自习室」章节，测试数量、React Router 7、最终复核提交 hash 已同步；
  - 该文件同时也包含零壹 TMS 内容，编辑时注意不要误改 TMS 部分。

---

## 10. 接手检查清单

- [ ] 先 `git fetch`、`git status`，确认当前分支和远端同步；不要覆盖用户未提交的改动。
- [ ] 读本文件 + `D:\virtual-study-room\README.md` + `D:\Obsidian Vault\02-Projects\虚拟自习室\24-复试-虚拟自习室代码导读.md`。
- [ ] 检查 3001 演示服务：`Invoke-RestMethod http://127.0.0.1:3001/api/health`；若需重启，先确认是否需要重新 `npm run seed:demo`。
- [ ] 跑 `D:\virtual-study-room\server` 的 `npm test`（130 项）和 `D:\virtual-study-room\client` 的 `npm run build`。
- [ ] 如需改动依赖，改完两端都用官方 registry 重新 audit，并保留 0 vulnerabilities。
- [ ] 新增大功能前先向用户确认范围和产品约束（尤其房间类型、统一计时、勿扰、好友边界）。
- [ ] 改完后同步 README、Obsidian 导读和简历素材中的数字 / 提交口径；未验证的事实明确标注。
- [ ] 清理任务临时文件；只有可复用脚本才考虑保留。
- [ ] 检查通过后可按用户既有授权提交并推送；推送前确认本地与远端分支。
- [ ] 把本交接文档更新到最新状态（尤其是 Render 部署结果、提交 hash、测试数量变化）。

---

**交接结论**：当前项目代码与本地演示环境可用，v5.0.1 复核问题已全部修复并推送；下一个 Agent 可以直接从「Render 实际部署」或「前端分包 / 真机验收」继续，不需要重新搭建项目。
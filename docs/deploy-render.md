# Render 部署指南（公网访问）

目标：不买服务器、不自己运维，把虚拟自习室部署到公网，任何地方的朋友都能直接打开链接使用。
项目已内置 `Dockerfile` 与 `render.yaml`，Render 会直接构建前端并启动 Express + Socket.IO 单进程服务。

> 定位提醒：这是个人作品集 / 自用展示项目，不追求高并发。Render 免费套餐足够演示与朋友试用，但会休眠且数据不持久；需要长期保留数据时按文末「持久化数据」操作。

---

## 一、前置准备

1. 代码已推送到 GitHub 仓库（当前仓库 `wyujie0502-netizen/virtual-study-room`，分支 `main`）。
2. 注册 / 登录 [Render](https://render.com)，用 GitHub 账号授权登录最方便。
3. 本地确认最新代码已通过：
   ```bash
   cd server && npm test
   cd ../client && npm run build
   ```

---

## 二、方式 A：Blueprint 一键部署（推荐）

1. Render Dashboard → **New +** → **Blueprint**。
2. 选择 GitHub 仓库 `wyujie0502-netizen/virtual-study-room` → Connect。
3. Render 读取根目录 `render.yaml`，显示服务 `virtual-study-room`（Docker / Free）。
4. 在环境变量里填写 `REGISTER_CODE`：
   - 填一个只有朋友知道的邀请码（例如 `study2028`）→ 只有拿到邀请码的人能注册；
   - 留空 → 任何人都可以注册。
5. 点击 **Apply**，等待构建（前端 Vite 构建 + 后端依赖安装，通常 2–4 分钟）。
6. 部署完成后得到 `https://<service-name>.onrender.com` 地址，打开即用。

`JWT_SECRET` 由 `generateValue: true` 自动生成高强度随机值；`NODE_ENV=production`、`TRUST_PROXY=1` 已在 `render.yaml` 配好。

---

## 三、方式 B：手动创建 Web Service

如果不想用 Blueprint，也可以手动配置：

| 配置项 | 值 |
| --- | --- |
| Type | Web Service |
| Repository | `wyujie0502-netizen/virtual-study-room` |
| Runtime | Docker |
| Dockerfile Path | `./Dockerfile` |
| Plan | Free |
| Health Check Path | `/api/health` |

环境变量：

| Key | Value | 说明 |
| --- | --- | --- |
| `NODE_ENV` | `production` | 开启生产安全校验（弱 `JWT_SECRET` 拒绝启动） |
| `JWT_SECRET` | 点击 Generate 生成，或自己填 ≥16 位随机串 | **必填** |
| `REGISTER_CODE` | 自定邀请码（可留空） | 控制谁能注册 |
| `TRUST_PROXY` | `1` | Render 在反向代理后，限流需要真实 IP |
| `LIBSQL_URL` | `file:/app/data/studyroom.db` | 免费实例容器内 SQLite |
| `BACKUP_DIR` | `/app/data/backups` | 在线备份目录 |

注意：
- 不需要设置 `PORT`，Render 自动注入，代码读取 `process.env.PORT`。
- 本项目前端由后端同源托管，**不需要**再单独建 Static Site，否则 `/api` 与 `/socket.io` 还要额外配代理。
- Render 原生支持 WebSocket，无需额外开关。

---

## 四、部署后自检

1. 打开站点，`/` 能看到 Landing 页；直接访问 `/api/health` 返回 `{"status":"ok","db":true,...}`。
2. 第一个注册的账号自动成为管理员；如果设置了 `REGISTER_CODE`，注册页需要填邀请码。
3. 用两个浏览器（或一个无痕窗口）分别登录两个账号，验证实时能力：
   - 同一房间里 A 开始专注，B 能看到 A 的状态变化（能否看到具体「正在做什么」取决于 A 的可见性开关）；
   - A 在大厅创建房间得到 6 位房间码，B 输入房间码加入；
   - 互加好友后发 1v1 私聊、发定向邀请。
4. 管理面板（管理员头像菜单 → 管理面板）可测试在线备份与下载；免费实例的备份也保存在临时容器盘里，重新部署会一起清空。

---

## 五、Render 免费套餐的两个限制（务必知道）

| 限制 | 表现 | 应对 |
| --- | --- | --- |
| 15 分钟无访问自动休眠 | 下一次打开冷启动约 30–60 秒，期间连接会等待或需刷新 | 演示前提前打开预热；个人展示完全够用 |
| 无持久化磁盘（临时文件系统） | 重新部署 / 服务重启后 SQLite 数据可能重置 | 演示用途忽略即可；需要保留账号、好友、专注记录时按下节挂持久盘 |

### 持久化数据（可选，付费）

1. 把服务实例类型从 Free 升级到付费套餐（如 Starter）。
2. 在服务 **Disks** 里 Add Disk：Name `studyroom-data`，Mount Path `/var/data`，Size 1 GB。
3. 修改环境变量：
   - `LIBSQL_URL=file:/var/data/studyroom.db`
   - `BACKUP_DIR=/var/data/backups`
4. 重新部署。此后 SQLite 数据库与在线备份都会落到持久盘，重新部署不丢数据。

> 若使用 Turso 云端数据库，也可把 `LIBSQL_URL` 配成 `libsql://...` 并填写 `LIBSQL_AUTH_TOKEN`；此时在线备份（依赖本地 `VACUUM INTO`）不可用，界面会给出提示。

---

## 六、常见问题

- **部署成功但打不开 / 502**：查看 Render Logs，确认有 `[安全]` 报错时已设置 `JWT_SECRET`；健康检查路径应为 `/api/health`。
- **注册时提示邀请码错误**：核对 Render 环境变量 `REGISTER_CODE`；修改环境变量后需要保存并等待服务重新部署。
- **聊天 / 计时状态不实时**：确认访问的是 Render 分配的 `https://...onrender.com` 地址而不是本地 static 页面；查看浏览器控制台是否有 WebSocket 连接错误。
- **登录后接口 401**：确认 `JWT_SECRET` 在多次部署之间保持不变（Blueprint 的 `generateValue` 只在首次创建时生成一次，之后不会变）。
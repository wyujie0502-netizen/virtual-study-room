# 部署到 Linux 云服务器（Docker Compose）

> 适合自用 / 小圈子朋友一起用（单实例 + SQLite，不用高并发架构）。
> 开发仍然可以在 Windows 上进行，这里只讲**生产运行环境**。

## 0. 准备

- 一台 Linux 云服务器（Ubuntu 22.04 / 24.04 LTS 最省心，1 核 1G 或 2 核 2G 足够）
- 云厂商控制台的安全组放行端口：
  - 先用 `IP:3001` 访问：放行 TCP `3001`
  - 后面要配域名 + HTTPS：再放行 TCP `80`、`443`（并可关闭 `3001` 的公网放行）
- 能 SSH 登录服务器（下文命令用 `sudo`）

## 1. 安装 Docker 与 Compose 插件

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# 退出 SSH 重新登录，让 docker 组生效
docker --version
docker compose version
```

> 如果服务器在国内拉取 Docker Hub 镜像较慢，可配置 Docker 镜像加速器（在云厂商容器镜像服务控制台获取专属加速地址，写入 `/etc/docker/daemon.json` 后 `sudo systemctl restart docker`）。

## 2. 拉取代码

```bash
cd ~
git clone https://github.com/wyujie0502-netizen/virtual-study-room.git
cd virtual-study-room
```

后续更新代码就是：

```bash
git pull
docker compose up -d --build
```

（数据在 Docker 命名卷里，重建容器不会丢；注意**不要**执行 `docker compose down -v`。）

## 3. 配置环境变量

```bash
cp .env.example .env
openssl rand -hex 32          # 生成一串随机密钥，复制到 .env 的 JWT_SECRET
nano .env
```

`.env` 至少要改：

```dotenv
PORT=3001
JWT_SECRET=把上面生成的随机串粘贴这里
REGISTER_CODE=自己起一个朋友之间用的邀请码
TRUST_PROXY=0
```

说明：

- `JWT_SECRET` 必填、至少 16 位；空值或使用占位值时生产环境会拒绝启动（日志会提示）。
- `REGISTER_CODE` 强烈建议设置：只有知道邀请码的人能注册；留空则任何人都能注册（虽然有注册限流）。
- 先不要提交 `.env`（`.gitignore` 与 `.dockerignore` 已忽略它）。

## 4. 启动并检查

```bash
docker compose up -d --build
docker compose ps                  # 等 STATUS 显示 Up (healthy)
docker compose logs -f --tail=50   # 看到「虚拟自习室 已启动」「数据库: OK」
```

健康检查：

```bash
curl http://127.0.0.1:3001/api/health
# 期望：{"status":"ok","db":true,...}
```

浏览器打开 `http://<服务器公网IP>:3001`。

> 如果云服务器系统自带 `ufw` 防火墙，还需要 `sudo ufw allow 3001/tcp`（或走云厂商安全组）。

## 5. 第一次使用

1. **你自己先注册第一个账号**——第一个注册用户会自动成为管理员；
2. 登录后进入大厅，创建房间、复制邀请链接，把「网址 + 邀请码」发给朋友；
3. 朋友打开链接注册（填邀请码）→ 登录 → 进入房间；
4. 管理员在大厅右上角「⚙️ 管理」里可以看到用户、房间和「数据备份」。

## 6. 数据备份与恢复

### 方式 A：管理面板一键备份（推荐日常用）

大厅右上角「⚙️ 管理」→「数据备份」→「立即备份」→ 列表里点「下载」保存到自己电脑。默认保留最近 7 份。

### 方式 B：命令行 / 定时备份

```bash
# 在服务器仓库目录执行：手动备份一份
docker compose exec studyroom node server/scripts/backup.js

# 查看容器内备份列表
docker compose exec studyroom ls -lh /app/data/backups

# 拷贝到宿主机当前目录的 backups/（先建目录）
mkdir -p backups
docker compose cp studyroom:/app/data/backups/<备份文件名>.db ./backups/
```

可选的每日定时备份（在服务器上 `crontab -e`，路径按实际修改）：

```cron
5 3 * * * cd /home/ubuntu/virtual-study-room && docker compose exec -T studyroom node server/scripts/backup.js >> /home/ubuntu/vsr-backup.log 2>&1
```

建议每隔一段时间把 `backups/` 里的文件下载到自己电脑一份（云服务器本身也可能坏）。

### 恢复某个备份

> 恢复会覆盖当前数据库，先确认备份文件已通过 `scp` 或管理面板下载到服务器仓库目录的 `backups/` 中。

```bash
cd ~/virtual-study-room
docker compose stop studyroom

# 清掉旧库（含 WAL/SHM）并写入备份文件；--entrypoint sh 不启动 Node，避免校验环境变量
docker compose run --rm --no-deps --entrypoint sh \
  -v "$PWD/backups:/backup:ro" studyroom \
  -c 'rm -f /app/data/studyroom.db /app/data/studyroom.db-wal /app/data/studyroom.db-shm && cp /backup/<备份文件名>.db /app/data/studyroom.db'

docker compose start studyroom
docker compose ps
```

> 注意：`docker compose down -v` 会**删除数据卷**（等于清库），千万不要在正式服执行。

## 7. 可选：域名 + HTTPS（Caddy，自动证书 + 自动支持 WebSocket）

不想折腾可以先只用 `http://IP:3001`：可以正常注册、进房、计时、聊天、用勿扰模式。但注意：

- 非 HTTPS 下 PWA 安装（Service Worker）不可用；
- 复制邀请链接会自动降级成兼容写法，仍可使用；
- 用域名 + HTTPS 后体验最完整。

步骤概要：

1. 域名 A 记录解析到服务器公网 IP；
2. 安全组放行 `80`、`443`；
3. 在服务器安装 Caddy（Ubuntu 可参考 Caddy 官方文档，或 `sudo apt install caddy`）；
4. 编辑 `/etc/caddy/Caddyfile`：

```caddyfile
study.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

5. `sudo systemctl reload caddy`，Caddy 会自动申请 Let's Encrypt 证书，并且原生转发 WebSocket（不需要额外配置）；
6. 修改 `.env`：`TRUST_PROXY=1`，然后 `docker compose up -d` 让限流拿到真实客户端 IP；同时建议在云安全组里关闭 `3001` 的公网放行，只开放 `80/443/22`。

> 中国大陆服务器绑定域名通常需要完成 ICP 备案；不备案可先用 `IP:3001` 给朋友用。

## 8. 常见问题

| 现象 | 排查 |
|---|---|
| 容器反复重启 | `docker compose logs --tail=100`；最常见是 `.env` 里 `JWT_SECRET` 没填或太短/占位值 |
| 浏览器打不开 `IP:3001` | 检查云安全组是否放行 TCP 3001、系统 `ufw` 是否放行、`docker compose ps` 是否 healthy |
| 3001 端口被占用 | 改 `.env` 的 `PORT` 为其它端口后 `docker compose up -d` |
| 朋友注册提示邀请码不正确 | 核对 `.env` 的 `REGISTER_CODE`，改完需要 `docker compose up -d` 重建容器生效 |
| 更新后数据还在吗 | 在，数据在 `studyroom-data` 卷；只要不执行 `down -v` 就不会删库 |
| 更新/重启时正在计时的人会怎样 | 进行中的内存计时器会清空（已结算的专注记录已落库）；建议提醒大家避开重启时段 |

## 9. 后续升级提示

- 当前是**单实例**：不要 `docker compose up --scale studyroom=2`，内存里的在线状态与个人计时器无法跨实例共享（扩展思路见笔记 v3 追问 Q8）。
- Dockerfile 的 `HEALTHCHECK` 使用 `process.env.PORT || 3001`，容器内部端口默认 `3001`（与 `docker-compose.yml` 的 `3001:3001` 对应）；只改 `.env` 的 `PORT` 只影响宿主机对外端口，若改容器内部端口需同时改 Dockerfile 的 `ENV PORT` 和 compose 的端口映射。
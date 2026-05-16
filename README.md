# wecom-ops-bot

企业微信智能机器人，用于服务器自动化运维。通过群聊指令查询服务状态、重启服务、查看日志；每天定时推送巡检报告；服务崩溃时实时告警。

基于 [@wecom/aibot-node-sdk](https://github.com/WecomTeam/aibot-node-sdk)，使用 WebSocket 长连接，无需公网域名或 IP 白名单。

## 功能

| 功能 | 说明 |
|------|------|
| **指令交互** | 群里 @ 机器人发指令，实时返回结果 |
| **每日巡检** | 每天指定时间自动推送服务器状态报告 |
| **崩溃告警** | 服务挂掉/频繁重启/磁盘超限时立即推送告警 |

### 支持指令

```
状态          实时负载 / 内存 / 磁盘 / PM2 服务列表
磁盘          磁盘分区详情
ssl           各域名 SSL 证书剩余天数
重启 <name>   重启指定 PM2 服务（如：重启 api）
日志 <name>   查看服务最近 40 行日志
帮助          显示指令列表
```

## 快速部署

### 1. 创建企业微信智能机器人

1. 登录 [企业微信管理后台](https://work.weixin.qq.com/wework_admin)
2. 应用管理 → 创建应用 → 选择**智能机器人**类型
3. 连接方式选择**长连接**
4. 记录 `Bot ID` 和 `Secret`

### 2. 获取群聊 CHAT_ID

1. 将机器人添加到目标群（群设置 → 添加成员 → 智能机器人）
2. 启动 bot 后，在群里发任意消息
3. 从日志中找到 `chatid` 字段，填入 `CHAT_ID`

### 3. 安装 & 配置

```bash
git clone https://github.com/nianyi778/wecom-ops-bot.git
cd wecom-ops-bot
npm install

cp .env.example .env
# 编辑 .env，填入 BOT_ID / BOT_SECRET / CHAT_ID 等
```

### 4. 启动

```bash
# 直接运行
node index.js

# 或用 PM2 守护进程
pm2 start index.js --name ops-bot
pm2 save
```

## 环境变量

| 变量 | 必填 | 说明 |
|------|------|------|
| `BOT_ID` | ✅ | 智能机器人 Bot ID |
| `BOT_SECRET` | ✅ | 智能机器人 Secret |
| `CHAT_ID` | ✅ | 目标群聊 ID |
| `PM2_PATH` | | PM2 路径，默认 `/usr/local/bin/pm2` |
| `DOMAINS` | | 监控 SSL 的域名，逗号分隔 |
| `DISK_ALERT_PCT` | | 磁盘告警阈值，默认 `80` |
| `MEM_ALERT_PCT` | | 内存告警阈值，默认 `85` |
| `REPORT_HOUR_BJT` | | 每日巡检时间（北京时间），默认 `9` |

## 告警规则

- **服务崩溃**：PM2 进程从 `online` 变为其他状态时立即告警
- **频繁重启**：1 分钟内重启次数 > 1 时告警
- **磁盘超限**：磁盘使用率超过 `DISK_ALERT_PCT` 时告警（每次超限只告警一次）

## 依赖

- Node.js >= 18
- PM2（用于管理进程）
- `@wecom/aibot-node-sdk`

## License

MIT

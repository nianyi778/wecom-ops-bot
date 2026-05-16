const { WSClient } = require("@wecom/aibot-node-sdk");
const { execSync } = require("child_process");
const { randomUUID } = require("crypto");

const BOT_ID  = process.env.BOT_ID;
const SECRET  = process.env.BOT_SECRET;
const CHAT_ID = process.env.CHAT_ID;
const PM2     = process.env.PM2_PATH || "/usr/local/bin/pm2";
const DOMAINS = (process.env.DOMAINS || "").split(",").filter(Boolean);
const DISK_ALERT_PCT  = parseInt(process.env.DISK_ALERT_PCT  || "80");
const MEM_ALERT_PCT   = parseInt(process.env.MEM_ALERT_PCT   || "85");
const REPORT_HOUR_BJT = parseInt(process.env.REPORT_HOUR_BJT || "9");

if (!BOT_ID || !SECRET || !CHAT_ID) {
  console.error("缺少必要环境变量：BOT_ID / BOT_SECRET / CHAT_ID");
  process.exit(1);
}

const client = new WSClient({
  botId: BOT_ID, secret: SECRET,
  maxReconnectAttempts: -1, maxAuthFailureAttempts: -1,
});

function run(cmd) {
  try { return execSync(cmd, { encoding: "utf8", timeout: 15000 }).trim(); }
  catch (e) { return "错误: " + e.message.slice(0, 200); }
}

// ── 数据采集 ──────────────────────────────────────────────
function getPm2() {
  return JSON.parse(run(PM2 + " jlist"));
}

function getStatus() {
  const load = run("cat /proc/loadavg").split(" ").slice(0, 3).join("/");
  const m = run("free -m").split("\n")[1].split(/\s+/);
  const memPct = Math.round(m[2] * 100 / m[1]);
  const dfh = run("df -h /").split("\n")[1].split(/\s+/);
  const df  = run("df /").split("\n")[1].split(/\s+/);
  let pm2Lines = "";
  try {
    pm2Lines = getPm2().map(p => {
      const icon = p.pm2_env.status === "online" ? "✅" : "❌";
      return icon + " **" + p.name + "**: " + p.pm2_env.status +
        "，重启" + p.pm2_env.restart_time + "次，内存" + Math.round(p.monit.memory / 1024 / 1024) + "MB";
    }).join("\n");
  } catch(e) { pm2Lines = "获取失败"; }
  return "## 🖥️ 实时状态\n\n**负载**（1/5/15分钟）\n> " + load +
    "\n\n**内存**\n> " + m[2] + "MB / " + m[1] + "MB（" + memPct + "%）" +
    "\n\n**磁盘**\n> " + dfh[2] + " / " + dfh[1] + "（" + df[4] + "）" +
    "\n\n**PM2 服务**\n" + pm2Lines;
}

function getSsl() {
  if (!DOMAINS.length) return "未配置域名";
  return DOMAINS.map(d => {
    const out = run("echo | openssl s_client -servername " + d + " -connect " + d + ":443 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null");
    if (!out) return "❓ " + d + "：检测失败";
    const days = Math.floor((new Date(out.split("=")[1]) - Date.now()) / 86400000);
    return (days > 30 ? "✅" : "⚠️") + " " + d + "：" + days + " 天";
  }).join("\n");
}

function buildDailyReport() {
  const now = new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
  const load = run("cat /proc/loadavg").split(" ").slice(0, 3).join("/");
  const m = run("free -m").split("\n")[1].split(/\s+/);
  const memPct = Math.round(m[2] * 100 / m[1]);
  const dfh = run("df -h /").split("\n")[1].split(/\s+/);
  const df  = run("df /").split("\n")[1].split(/\s+/);
  const diskPct = parseInt(df[4]);

  let pm2Lines = "", pm2Alerts = [];
  try {
    getPm2().forEach(p => {
      const icon = p.pm2_env.status === "online" ? "✅" : "❌";
      pm2Lines += icon + " **" + p.name + "**: " + p.pm2_env.status +
        "，重启" + p.pm2_env.restart_time + "次，内存" + Math.round(p.monit.memory / 1024 / 1024) + "MB\n";
      if (p.pm2_env.status !== "online") pm2Alerts.push("❗ " + p.name + " 不在线");
      if (p.pm2_env.restart_time > 20) pm2Alerts.push("⚠️ " + p.name + " 重启" + p.pm2_env.restart_time + "次");
    });
  } catch(e) { pm2Lines = "获取失败\n"; }

  const allAlerts = [...pm2Alerts];
  if (diskPct > DISK_ALERT_PCT) allAlerts.push("⚠️ 磁盘使用率 " + diskPct + "%");
  if (memPct   > MEM_ALERT_PCT)  allAlerts.push("⚠️ 内存使用率 " + memPct + "%");

  return "## 🖥️ 每日巡检 " + now + "\n\n" +
    "**负载**（1/5/15分钟）\n> " + load + "\n\n" +
    "**内存**\n> " + m[2] + "MB / " + m[1] + "MB（" + memPct + "%）\n\n" +
    "**磁盘**\n> " + dfh[2] + " / " + dfh[1] + "（" + df[4] + "）\n\n" +
    "**PM2 服务**\n" + pm2Lines + "\n" +
    (DOMAINS.length ? "**SSL 证书**\n" + getSsl() + "\n\n" : "") +
    "**告警**\n" + (allAlerts.length ? allAlerts.join("\n") : "✅ 无异常");
}

// ── 指令表 ────────────────────────────────────────────────
const CMDS = {
  "状态":     getStatus,
  "status":   getStatus,
  "磁盘":     () => "**磁盘详情**\n```\n" + run("df -h") + "\n```",
  "ssl":      getSsl,
  "SSL":      getSsl,
  "帮助":     () => "**支持指令：**\n• 状态 — 实时负载/内存/磁盘/服务\n• 磁盘 — 磁盘详情\n• ssl — 证书天数\n• 重启 <name> — 重启 PM2 服务\n• 日志 <name> — 查看服务日志\n• 帮助",
};

// 动态重启/日志指令
function handleDynamic(text) {
  const restartMatch = text.match(/^重启\s+(\S+)$/);
  if (restartMatch) {
    const name = restartMatch[1];
    run(PM2 + " restart " + name);
    return "✅ " + name + " 已重启";
  }
  const logMatch = text.match(/^日志\s+(\S+)$/);
  if (logMatch) {
    const name = logMatch[1];
    return "```\n" + run(PM2 + " logs " + name + " --lines 40 --nostream 2>&1 | tail -40") + "\n```";
  }
  return null;
}

// ── 消息处理 ──────────────────────────────────────────────
client.on("message.text", async (frame) => {
  const content = (frame.body?.text?.content) || "";
  const text = content.replace(/^@\S+\s*/, "").trim();
  const streamId = randomUUID();
  try {
    const handler = CMDS[text];
    const reply = handler
      ? handler()
      : (handleDynamic(text) ?? "不认识「" + text + "」，发「帮助」查看指令");
    await client.replyStream(frame, streamId, reply, true);
  } catch (e) {
    await client.replyStream(frame, streamId, "❌ 出错: " + e.message, true);
  }
});

// ── 每日早报 ──────────────────────────────────────────────
let lastReportDay = -1;
function scheduleReport() {
  const targetUTCHour = (REPORT_HOUR_BJT - 8 + 24) % 24;
  setInterval(async () => {
    const now = new Date();
    if (now.getUTCHours() === targetUTCHour && now.getUTCMinutes() === 0) {
      const day = now.getUTCDate();
      if (day !== lastReportDay) {
        lastReportDay = day;
        try {
          await client.sendMessage(CHAT_ID, {
            msgtype: "markdown",
            markdown: { content: buildDailyReport() }
          });
          console.log("[report] 每日巡检已发送");
        } catch(e) { console.error("[report] 发送失败:", e.message); }
      }
    }
  }, 60000);
}

// ── 崩溃监控 ──────────────────────────────────────────────
const prevState = {};
function startMonitor() {
  setInterval(async () => {
    const alerts = [];
    try {
      const procs = getPm2();
      for (const p of procs) {
        const { name } = p;
        const status = p.pm2_env.status;
        const restarts = p.pm2_env.restart_time;
        const prev = prevState[name];
        if (prev) {
          if (prev.status === "online" && status !== "online")
            alerts.push("❗ **" + name + "** 服务挂了：" + status);
          if (restarts > prev.restarts + 1)
            alerts.push("⚠️ **" + name + "** 1分钟内重启了 " + (restarts - prev.restarts) + " 次（总计" + restarts + "次）");
        }
        prevState[name] = { status, restarts };
      }
      const diskPct = parseInt(run("df /").split("\n")[1].split(/\s+/)[4]);
      if (!prevState.__disk_alerted && diskPct > DISK_ALERT_PCT) {
        alerts.push("⚠️ 磁盘使用率 **" + diskPct + "%**，请注意清理");
        prevState.__disk_alerted = true;
      } else if (diskPct <= DISK_ALERT_PCT) {
        prevState.__disk_alerted = false;
      }
    } catch(e) { console.error("[monitor]", e.message); }

    if (alerts.length) {
      try {
        await client.sendMessage(CHAT_ID, {
          msgtype: "markdown",
          markdown: { content: "## 🚨 运维告警\n\n" + alerts.join("\n") }
        });
        console.log("[alert]", alerts.join(" | "));
      } catch(e) { console.error("[alert] 发送失败:", e.message); }
    }
  }, 60000);
}

// ── 启动 ──────────────────────────────────────────────────
client.on("authenticated", () => {
  console.log("[bot] 连接成功，启动监控和定时任务");
  scheduleReport();
  startMonitor();
});

client.on("error", (err) => console.error("[error]", err.message));
client.connect();
console.log("[bot] 西郊运维助手启动中...");

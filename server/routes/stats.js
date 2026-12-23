const express = require('express');
const { stmts } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { cstDateStr, addDaysStr, isValidDateStr } = require('../utils/time');

const router = express.Router();

router.use(authMiddleware);

// ==================== 工具：格式化时长为可读字符串 ====================
function formatDisplayTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`;
  return `${mins} 分钟`;
}

function formatShortTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

// 北京时间（UTC+8）自然日工具统一放在 ../utils/time.js 中

// ==================== 计算连续学习天数 ====================
async function calculateStreak(userId) {
  const days = await stmts.getUserFocusDays(userId);
  if (!days || days.length === 0) return 0;

  const todayStr = cstDateStr();
  const dateSet = new Set(days.map((d) => d.date));

  // 今天还没学：允许从昨天起算；昨天也没学则连续中断
  if (!dateSet.has(todayStr)) {
    const yesterdayStr = addDaysStr(todayStr, -1);
    if (!dateSet.has(yesterdayStr)) return 0;
  }

  // days 已按 date DESC 排序，取不晚于今天的最近一天，按 UTC 零点逐日往前数（避免本地时区/夏令时干扰）
  const latest = days[0].date <= todayStr ? days[0].date : todayStr;
  let streak = 0;
  let cursor = Date.parse(`${latest}T00:00:00Z`);
  while (dateSet.has(new Date(cursor).toISOString().slice(0, 10))) {
    streak++;
    cursor -= 24 * 60 * 60 * 1000;
  }
  return streak;
}

// GET /api/stats/personal — 个人专注统计（简版，保持向后兼容）
router.get('/personal', async (req, res) => {
  const result = await stmts.getUserFocusStats(req.user.id);
  const totalSeconds = result ? result.total_seconds : 0;

  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  res.json({
    userId: req.user.id,
    nickname: req.user.nickname,
    totalSeconds,
    totalMinutes,
    displayTime: hours > 0 ? `${hours} 小时 ${minutes} 分钟` : `${minutes} 分钟`,
  });
});

// GET /api/stats/dashboard — 个人仪表盘（完整统计）
router.get('/dashboard', async (req, res) => {
  const userId = req.user.id;

  const total = await stmts.getUserFocusStats(userId);
  const totalSeconds = total ? total.total_seconds : 0;

  const today = cstDateStr();
  const todayStats = await stmts.getUserDailyFocus(userId, today);
  const todaySeconds = todayStats ? todayStats.total_seconds : 0;

  const streak = await calculateStreak(userId);

  const weeklyData = await stmts.getUserWeeklyFocus(userId);
  const weekMap = {};
  for (const row of weeklyData) {
    weekMap[row.date] = row.total_seconds;
  }

  const weekDays = [];
  // 按北京时间的「今天」推算本周一到周日
  const [ty, tm, td] = today.split('-').map(Number);
  const todayUtc = new Date(Date.UTC(ty, tm - 1, td));
  const dayOfWeek = todayUtc.getUTCDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const weekMonday = addDaysStr(today, mondayOffset);
  const weekSunday = addDaysStr(weekMonday, 6);

  for (let i = 0; i < 7; i++) {
    const dateStr = addDaysStr(weekMonday, i);
    const seconds = weekMap[dateStr] || 0;
    weekDays.push({
      date: dateStr,
      dayLabel: ['一', '二', '三', '四', '五', '六', '日'][i],
      totalSeconds: seconds,
      displayTime: formatShortTime(seconds),
      isToday: dateStr === today,
    });
  }

  const sessionCountResult = await stmts.getUserSessionCount(userId);
  const sessionCount = sessionCountResult ? sessionCountResult.count : 0;

  const weekTotalSeconds = weekDays.reduce((sum, d) => sum + d.totalSeconds, 0);
  const goalRow = await stmts.getUserWeeklyGoal(userId);
  const weeklyGoalMinutes = goalRow ? goalRow.weekly_goal_minutes : 0;

  // 本周各科专注时长分布
  const subjectRows = await stmts.getUserSubjectFocus(userId, weekMonday, weekSunday);
  const subjectTotal = subjectRows.reduce((sum, row) => sum + Number(row.total_seconds || 0), 0);
  const subjectStats = subjectRows.map((row) => ({
    subject: row.subject,
    totalSeconds: Number(row.total_seconds || 0),
    displayTime: formatDisplayTime(Number(row.total_seconds || 0)),
    percent: subjectTotal > 0 ? Math.round((Number(row.total_seconds || 0) / subjectTotal) * 100) : 0,
  }));

  res.json({
    totalSeconds,
    todaySeconds,
    streak,
    sessionCount,
    weekDays,
    weekStart: weekMonday,
    weekEnd: weekSunday,
    displayTotal: formatDisplayTime(totalSeconds),
    displayToday: formatDisplayTime(todaySeconds),
    weekTotalSeconds,
    weeklyGoalMinutes,
    subjectStats,
  });
});

// GET /api/stats/calendar?month=YYYY-MM — 月历打卡数据（北京时间口径）
router.get('/calendar', async (req, res) => {
  const userId = req.user.id;
  let month = req.query.month;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) {
    month = cstDateStr().slice(0, 7);
  }
  const rows = await stmts.getUserMonthlyFocus(userId, month);
  res.json({
    month,
    days: rows.map((r) => ({
      date: r.date,
      totalSeconds: r.total_seconds,
    })),
  });
});

// GET /api/stats/goal — 读取个人周目标
router.get('/goal', async (req, res) => {
  const goalRow = await stmts.getUserWeeklyGoal(req.user.id);
  res.json({ weeklyGoalMinutes: goalRow ? goalRow.weekly_goal_minutes : 0 });
});

// PUT /api/stats/goal — 设置个人周目标（单位：分钟，0 表示不设目标）
router.put('/goal', async (req, res) => {
  const value = Number(req.body?.weeklyGoalMinutes);
  if (!Number.isFinite(value) || value < 0 || value > 10080) {
    return res.status(400).json({ error: '周目标需为 0 ~ 10080 之间的分钟数' });
  }
  const minutes = Math.floor(value);
  await stmts.setUserWeeklyGoal(req.user.id, minutes);
  res.json({ weeklyGoalMinutes: minutes });
});

// GET /api/stats/sessions — 最近学习记录
router.get('/sessions', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 50);
  const sessions = await stmts.getUserSessions(req.user.id, limit);

  const result = sessions.map((s) => ({
    id: s.id,
    roomId: s.room_id,
    roomName: s.room_name || '(已删除的房间)',
    startTime: s.start_time,
    endTime: s.end_time,
    durationSeconds: s.duration_seconds,
    displayDuration: formatDisplayTime(s.duration_seconds),
    taskId: s.task_id || null,
    taskTitle: s.task_title || null,
    subject: s.subject || null,
    activity: s.activity || null,
  }));

  res.json({ sessions: result });
});

// GET /api/stats/leaderboard/:roomId — 房间排行榜
router.get('/leaderboard/:roomId', async (req, res) => {
  const leaderboard = await stmts.getRoomFocusLeaderboard(req.params.roomId);
  res.json({
    roomId: parseInt(req.params.roomId),
    leaderboard: leaderboard.map((entry, index) => ({
      rank: index + 1,
      userId: entry.user_id,
      nickname: entry.nickname,
      totalSeconds: entry.total_seconds,
      totalMinutes: Math.floor(entry.total_seconds / 60),
      displayTime: formatDisplayTime(entry.total_seconds),
    })),
  });
});

module.exports = router;

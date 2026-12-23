const express = require('express');
const { stmts } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { cstDateStr, addDaysStr, daysBetween, isValidDateStr } = require('../utils/time');

const router = express.Router();
router.use(authMiddleware);

const GOAL_TYPES = ['long_term', 'stage'];
const GOAL_STATUS = ['active', 'completed', 'abandoned'];
const TASK_STATUS = ['todo', 'done'];

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseProgress(value) {
  if (value === null || value === undefined || value === '') return { ok: true, value: null };
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: '手动进度需在 0 ~ 100 之间' };
  return { ok: true, value: Math.round(n) };
}

function parseEstimate(value) {
  if (value === null || value === undefined || value === '') return { ok: true, value: 0 };
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1440) return { ok: false, error: '预计时长需在 0 ~ 1440 分钟之间' };
  return { ok: true, value: Math.round(n) };
}

function clampProgress(n) {
  return Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
}

function mapTask(row, focusMap) {
  return {
    id: row.id,
    goalId: row.goal_id || null,
    title: row.title,
    subject: row.subject || '',
    estimatedMinutes: Number(row.estimated_minutes || 0),
    planDate: row.plan_date,
    status: row.status,
    completedAt: row.completed_at || null,
    focusedSeconds: Number(focusMap[row.id] || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function buildGoalViews(goalRows, taskRows) {
  const tasksByGoal = new Map();
  for (const t of taskRows) {
    if (!t.goal_id) continue;
    if (!tasksByGoal.has(t.goal_id)) tasksByGoal.set(t.goal_id, []);
    tasksByGoal.get(t.goal_id).push(t);
  }

  const stages = goalRows.filter((g) => g.goal_type === 'stage');
  const stageViews = new Map();
  for (const g of stages) {
    const linked = tasksByGoal.get(g.id) || [];
    const done = linked.filter((t) => t.status === 'done').length;
    let progress;
    if (g.status === 'completed') progress = 100;
    else if (linked.length > 0) progress = clampProgress((done / linked.length) * 100);
    else progress = clampProgress(g.manual_progress ?? 0);
    stageViews.set(g.id, {
      id: g.id,
      goalType: 'stage',
      parentId: g.parent_id || null,
      title: g.title,
      description: g.description || '',
      subject: g.subject || '',
      startDate: g.start_date || null,
      deadline: g.deadline || null,
      status: g.status,
      manualProgress: g.manual_progress ?? null,
      progress,
      taskTotal: linked.length,
      taskDone: done,
      createdAt: g.created_at,
      updatedAt: g.updated_at,
    });
  }

  const longViews = [];
  for (const g of goalRows.filter((x) => x.goal_type === 'long_term')) {
    const children = stages.filter((s) => s.parent_id === g.id && s.status !== 'abandoned').map((s) => stageViews.get(s.id));
    let progress;
    if (g.status === 'completed') progress = 100;
    else if (children.length > 0) {
      progress = clampProgress(children.reduce((sum, c) => sum + c.progress, 0) / children.length);
    } else {
      progress = clampProgress(g.manual_progress ?? 0);
    }
    longViews.push({
      id: g.id,
      goalType: 'long_term',
      parentId: null,
      title: g.title,
      description: g.description || '',
      subject: g.subject || '',
      startDate: g.start_date || null,
      deadline: g.deadline || null,
      status: g.status,
      manualProgress: g.manual_progress ?? null,
      progress,
      stageCount: children.length,
      stageDone: children.filter((c) => c.status === 'completed').length,
      linkedTaskTotal: children.reduce((sum, c) => sum + c.taskTotal, 0),
      linkedTaskDone: children.reduce((sum, c) => sum + c.taskDone, 0),
      createdAt: g.created_at,
      updatedAt: g.updated_at,
    });
  }

  return { longTermGoals: longViews, stageGoals: Array.from(stageViews.values()) };
}

// GET /api/plans?date=YYYY-MM-DD — 个人学习计划全量视图（三层：长期目标 / 阶段目标 / 每日任务）
//   仅返回当前登录用户自己的数据（个人主页信息，不对好友公开）
router.get('/', async (req, res) => {
  const userId = req.user.id;
  const today = cstDateStr();
  const date = isValidDateStr(req.query.date) ? req.query.date : today;

  const goalRows = await stmts.findGoals(userId);
  const taskRows = await stmts.findTasks(userId);
  const focusMap = await stmts.getUserTaskFocusSeconds(userId);

  const { longTermGoals, stageGoals } = buildGoalViews(goalRows, taskRows);

  // 给目标补充剩余天数（按北京时间「今天」计算）
  for (const g of longTermGoals) {
    g.daysLeft = g.deadline ? daysBetween(today, g.deadline) : null;
  }
  for (const g of stageGoals) {
    g.daysLeft = g.deadline ? daysBetween(today, g.deadline) : null;
  }

  const tasks = taskRows.map((t) => mapTask(t, focusMap));

  res.json({
    date,
    today,
    tomorrow: addDaysStr(today, 1),
    longTermGoals,
    stageGoals,
    tasks,
  });
});

// ==================== 长期目标 / 阶段目标 ====================

// POST /api/plans/goals — 新建目标（goalType: long_term | stage）
router.post('/goals', async (req, res) => {
  const userId = req.user.id;
  const body = req.body || {};
  const goalType = body.goalType === 'stage' ? 'stage' : body.goalType === 'long_term' ? 'long_term' : null;
  if (!goalType) return res.status(400).json({ error: '目标类型只能是长期目标或阶段目标' });

  const title = cleanText(body.title, 60);
  if (!title) return res.status(400).json({ error: '目标标题不能为空' });
  const description = cleanText(body.description, 500);
  const subject = cleanText(body.subject, 20);

  const startDate = body.startDate ? String(body.startDate) : null;
  const deadline = body.deadline ? String(body.deadline) : null;
  if (startDate && !isValidDateStr(startDate)) return res.status(400).json({ error: '开始日期格式应为 YYYY-MM-DD' });
  if (deadline && !isValidDateStr(deadline)) return res.status(400).json({ error: '截止日期格式应为 YYYY-MM-DD' });
  if (startDate && deadline && deadline < startDate) {
    return res.status(400).json({ error: '截止日期不能早于开始日期' });
  }

  const progress = parseProgress(body.manualProgress);
  if (!progress.ok) return res.status(400).json({ error: progress.error });

  let parentId = null;
  if (goalType === 'stage' && body.parentId != null && body.parentId !== '') {
    const parent = await stmts.findGoalById(Number(body.parentId), userId);
    if (!parent || parent.goal_type !== 'long_term') {
      return res.status(400).json({ error: '关联的长期目标不存在' });
    }
    parentId = parent.id;
  }

  const status = GOAL_STATUS.includes(body.status) ? body.status : 'active';
  const result = await stmts.insertGoal(userId, {
    goal_type: goalType,
    parent_id: parentId,
    title,
    description,
    subject,
    start_date: startDate,
    deadline,
    status,
    manual_progress: progress.value,
  });
  const row = await stmts.findGoalById(result.lastInsertRowid, userId);
  res.status(201).json({
    goal: {
      id: row.id,
      goalType: row.goal_type,
      parentId: row.parent_id || null,
      title: row.title,
      description: row.description || '',
      subject: row.subject || '',
      startDate: row.start_date || null,
      deadline: row.deadline || null,
      status: row.status,
      manualProgress: row.manual_progress ?? null,
    },
  });
});

// PUT /api/plans/goals/:id — 修改目标（支持只传要改的字段）
router.put('/goals/:id', async (req, res) => {
  const userId = req.user.id;
  const goal = await stmts.findGoalById(req.params.id, userId);
  if (!goal) return res.status(404).json({ error: '目标不存在' });

  const body = req.body || {};
  const data = {};

  if (Object.prototype.hasOwnProperty.call(body, 'title')) {
    const title = cleanText(body.title, 60);
    if (!title) return res.status(400).json({ error: '目标标题不能为空' });
    data.title = title;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'description')) {
    data.description = cleanText(body.description, 500);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'subject')) {
    data.subject = cleanText(body.subject, 20);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'startDate')) {
    if (body.startDate && !isValidDateStr(String(body.startDate))) {
      return res.status(400).json({ error: '开始日期格式应为 YYYY-MM-DD' });
    }
    data.start_date = body.startDate ? String(body.startDate) : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'deadline')) {
    if (body.deadline && !isValidDateStr(String(body.deadline))) {
      return res.status(400).json({ error: '截止日期格式应为 YYYY-MM-DD' });
    }
    data.deadline = body.deadline ? String(body.deadline) : null;
  }
  const nextStart = Object.prototype.hasOwnProperty.call(data, 'start_date') ? data.start_date : goal.start_date;
  const nextDeadline = Object.prototype.hasOwnProperty.call(data, 'deadline') ? data.deadline : goal.deadline;
  if (nextStart && nextDeadline && nextDeadline < nextStart) {
    return res.status(400).json({ error: '截止日期不能早于开始日期' });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (!GOAL_STATUS.includes(body.status)) return res.status(400).json({ error: '无效的目标状态' });
    data.status = body.status;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'manualProgress')) {
    const p = parseProgress(body.manualProgress);
    if (!p.ok) return res.status(400).json({ error: p.error });
    data.manual_progress = p.value;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'parentId') && goal.goal_type === 'stage') {
    if (body.parentId === null || body.parentId === '') {
      data.parent_id = null;
    } else {
      const parent = await stmts.findGoalById(Number(body.parentId), userId);
      if (!parent || parent.goal_type !== 'long_term') {
        return res.status(400).json({ error: '关联的长期目标不存在' });
      }
      data.parent_id = parent.id;
    }
  }

  await stmts.updateGoal(goal.id, userId, data);
  res.json({ success: true });
});

// DELETE /api/plans/goals/:id — 删除目标（阶段目标解除与长期目标/任务的关联，不删除任务）
router.delete('/goals/:id', async (req, res) => {
  const goal = await stmts.findGoalById(req.params.id, req.user.id);
  if (!goal) return res.status(404).json({ error: '目标不存在' });
  await stmts.deleteGoal(goal.id, req.user.id);
  res.json({ success: true });
});

// ==================== 每日任务 ====================

function mapInsertedTask(task) {
  return {
    id: task.id,
    goalId: task.goal_id || null,
    title: task.title,
    subject: task.subject || '',
    estimatedMinutes: Number(task.estimated_minutes || 0),
    planDate: task.plan_date,
    status: task.status,
    completedAt: task.completed_at || null,
    focusedSeconds: 0,
  };
}

// POST /api/plans/tasks — 新建每日任务（计划日期默认北京时间今天，可提前加明天）
router.post('/tasks', async (req, res) => {
  const userId = req.user.id;
  const body = req.body || {};
  const title = cleanText(body.title, 80);
  if (!title) return res.status(400).json({ error: '任务标题不能为空' });
  const subject = cleanText(body.subject, 20);

  const estimate = parseEstimate(body.estimatedMinutes);
  if (!estimate.ok) return res.status(400).json({ error: estimate.error });

  const planDate = body.planDate ? String(body.planDate) : cstDateStr();
  if (!isValidDateStr(planDate)) return res.status(400).json({ error: '计划日期格式应为 YYYY-MM-DD' });

  let goalId = null;
  if (body.goalId != null && body.goalId !== '') {
    const goal = await stmts.findGoalById(Number(body.goalId), userId);
    if (!goal || goal.goal_type !== 'stage') {
      return res.status(400).json({ error: '每日任务只能关联阶段目标' });
    }
    goalId = goal.id;
  }

  const result = await stmts.insertTask(userId, {
    goal_id: goalId,
    title,
    subject,
    estimated_minutes: estimate.value,
    plan_date: planDate,
    status: 'todo',
  });
  const row = await stmts.findTaskById(result.lastInsertRowid, userId);
  res.status(201).json({ task: mapInsertedTask(row) });
});

// POST /api/plans/tasks/rollover — 未完成任务一键顺延到明天
router.post('/tasks/rollover', async (req, res) => {
  const userId = req.user.id;
  const fromDate = req.body?.fromDate ? String(req.body.fromDate) : cstDateStr();
  if (!isValidDateStr(fromDate)) return res.status(400).json({ error: '日期格式应为 YYYY-MM-DD' });
  const toDate = addDaysStr(fromDate, 1);
  const result = await stmts.rolloverTasks(userId, fromDate, toDate);
  res.json({ fromDate, toDate, moved: result.changes || 0 });
});

// PUT /api/plans/tasks/:id — 修改任务（标题/科目/预计时长/计划日期/完成状态/关联阶段目标）
router.put('/tasks/:id', async (req, res) => {
  const userId = req.user.id;
  const task = await stmts.findTaskById(req.params.id, userId);
  if (!task) return res.status(404).json({ error: '任务不存在' });

  const body = req.body || {};
  const data = {};
  if (Object.prototype.hasOwnProperty.call(body, 'title')) {
    const title = cleanText(body.title, 80);
    if (!title) return res.status(400).json({ error: '任务标题不能为空' });
    data.title = title;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'subject')) {
    data.subject = cleanText(body.subject, 20);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'estimatedMinutes')) {
    const estimate = parseEstimate(body.estimatedMinutes);
    if (!estimate.ok) return res.status(400).json({ error: estimate.error });
    data.estimated_minutes = estimate.value;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'planDate')) {
    if (!isValidDateStr(String(body.planDate))) return res.status(400).json({ error: '计划日期格式应为 YYYY-MM-DD' });
    data.plan_date = String(body.planDate);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (!TASK_STATUS.includes(body.status)) return res.status(400).json({ error: '无效的任务状态' });
    data.status = body.status;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'goalId')) {
    if (body.goalId === null || body.goalId === '') {
      data.goal_id = null;
    } else {
      const goal = await stmts.findGoalById(Number(body.goalId), userId);
      if (!goal || goal.goal_type !== 'stage') {
        return res.status(400).json({ error: '每日任务只能关联阶段目标' });
      }
      data.goal_id = goal.id;
    }
  }

  await stmts.updateTask(task.id, userId, data);
  const updated = await stmts.findTaskById(task.id, userId);
  const focusMap = await stmts.getUserTaskFocusSeconds(userId);
  res.json({ task: mapTask(updated, focusMap) });
});

// DELETE /api/plans/tasks/:id
router.delete('/tasks/:id', async (req, res) => {
  const task = await stmts.findTaskById(req.params.id, req.user.id);
  if (!task) return res.status(404).json({ error: '任务不存在' });
  await stmts.deleteTask(task.id, req.user.id);
  res.json({ success: true });
});

module.exports = router;
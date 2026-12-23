import { useMemo, useState } from 'react';
import api from '../services/api';
import Icon, { cx } from './Icon';
import { Badge, Button, ConfirmDialog, Input, Modal } from './ui';
import { useToast } from './Toast';

const SUBJECT_SUGGESTIONS = ['408', '数学', '英语', '政治', '专业课', '其他'];
const STATUS_META = {
  active: { label: '进行中', tone: 'green' },
  completed: { label: '已完成', tone: 'blue' },
  abandoned: { label: '已放弃', tone: 'neutral' },
};

function formatMinutes(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r > 0 ? `${h} 小时 ${r} 分钟` : `${h} 小时`;
}

function formatSeconds(sec) {
  const m = Math.floor((Number(sec) || 0) / 60);
  return formatMinutes(m);
}

function countdownText(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return '未设截止';
  if (daysLeft > 0) return `还剩 ${daysLeft} 天`;
  if (daysLeft === 0) return '今天截止';
  return `已逾期 ${Math.abs(daysLeft)} 天`;
}

function ProgressBar({ value, tone = 'brand' }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="h-2 overflow-hidden rounded-full bg-ink-100">
      <div
        className={cx(
          'h-full rounded-full transition-all duration-500',
          tone === 'amber' ? 'bg-amber-500' : pct >= 100 ? 'bg-brand-600' : 'bg-brand-500'
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function GoalModal({ open, mode, goalType, initial, longTermGoals, today, onClose, onSaved }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [parentId, setParentId] = useState('');
  const [manualProgress, setManualProgress] = useState('');
  const [status, setStatus] = useState('active');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // 每次打开时回填
  const [lastKey, setLastKey] = useState('');
  const key = `${open}-${mode}-${goalType}-${initial?.id || ''}`;
  if (key !== lastKey && open) {
    setLastKey(key);
    setTitle(initial?.title || '');
    setDescription(initial?.description || '');
    setSubject(initial?.subject || '');
    setStartDate(initial?.startDate || '');
    setDeadline(initial?.deadline || '');
    setParentId(initial?.parentId ? String(initial.parentId) : '');
    setManualProgress(initial?.manualProgress ?? '');
    setStatus(initial?.status || 'active');
    setError('');
  }

  const isStage = goalType === 'stage';
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) { setError('请填写目标标题'); return; }
    setSaving(true);
    setError('');
    const body = {
      title: title.trim(),
      description: description.trim(),
      subject: subject.trim(),
      startDate: startDate || null,
      deadline: deadline || null,
      manualProgress: manualProgress === '' ? null : Number(manualProgress),
      status,
    };
    if (isStage) body.parentId = parentId ? Number(parentId) : null;
    try {
      if (mode === 'edit') {
        await api.put(`/plans/goals/${initial.id}`, body);
        toast.success('目标已更新');
      } else {
        await api.post('/plans/goals', { ...body, goalType });
        toast.success(isStage ? '阶段目标已创建' : '长期目标已创建');
      }
      onClose();
      await onSaved();
    } catch (err) {
      setError(err.response?.data?.error || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title={mode === 'edit' ? '编辑目标' : (isStage ? '新建阶段目标' : '新建长期目标')}
      description={isStage ? '阶段目标可以关联长期目标，也可以独立存在' : '长期目标可以关联若干阶段目标，进度自动取阶段平均'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>取消</Button>
          <Button type="submit" form="goal-form" loading={saving}>保存</Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" /><span>{error}</span>
          </div>
        )}
        <Input label="目标标题" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isStage ? '例如：完成 408 数据结构一轮' : '例如：2028 考研上岸'} maxLength={40} autoFocus />
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-ink-700">说明（可选）</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="为什么想完成它？完成标准是什么？"
            className="w-full rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-sm text-ink-800 placeholder:text-ink-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Input label="科目（可选）" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="如 408 / 数学 / 英语" maxLength={20} list="plan-subject-list" />
          {isStage && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink-700">关联长期目标</span>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm text-ink-800 focus:border-brand-500 focus:outline-none"
              >
                <option value="">不关联</option>
                {(longTermGoals || []).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label={isStage ? '开始日期（可选）' : '开始日期（可选）'} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input label={isStage ? '截止日期（可选）' : '目标日期（可选）'} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="手动进度 %（可选）"
            type="number"
            min="0"
            max="100"
            value={manualProgress}
            onChange={(e) => setManualProgress(e.target.value)}
            placeholder="0-100"
            hint={isStage ? '未关联每日任务时生效' : '未关联阶段目标时生效'}
          />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink-700">状态</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-[42px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm text-ink-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="active">进行中</option>
              <option value="completed">已完成</option>
              <option value="abandoned">已放弃</option>
            </select>
          </label>
        </div>
        <datalist id="plan-subject-list">
          {SUBJECT_SUGGESTIONS.map((s) => <option key={s} value={s} />)}
        </datalist>
      </form>
    </Modal>
  );
}

function TaskModal({ open, mode, initial, defaultDate, stageGoals, onClose, onSaved }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [planDate, setPlanDate] = useState(defaultDate || '');
  const [goalId, setGoalId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [lastKey, setLastKey] = useState('');
  const key = `${open}-${mode}-${initial?.id || ''}`;
  if (key !== lastKey && open) {
    setLastKey(key);
    setTitle(initial?.title || '');
    setSubject(initial?.subject || '');
    setEstimatedMinutes(initial?.estimatedMinutes ? String(initial.estimatedMinutes) : '');
    setPlanDate(initial?.planDate || defaultDate || '');
    setGoalId(initial?.goalId ? String(initial.goalId) : '');
    setError('');
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) { setError('请填写任务标题'); return; }
    setSaving(true);
    setError('');
    const body = {
      title: title.trim(),
      subject: subject.trim(),
      estimatedMinutes: estimatedMinutes === '' ? 0 : Number(estimatedMinutes),
      planDate,
      goalId: goalId ? Number(goalId) : null,
    };
    try {
      if (mode === 'edit') await api.put(`/plans/tasks/${initial.id}`, body);
      else await api.post('/plans/tasks', body);
      toast.success(mode === 'edit' ? '任务已更新' : '任务已添加');
      onClose();
      await onSaved();
    } catch (err) {
      setError(err.response?.data?.error || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      title={mode === 'edit' ? '编辑每日任务' : '添加每日任务'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>取消</Button>
          <Button type="submit" form="task-form" loading={saving}>保存</Button>
        </>
      }
    >
      <form id="task-form" onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" /><span>{error}</span>
          </div>
        )}
        <Input label="任务内容" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：408 真题 2020 选择题" maxLength={40} autoFocus />
        <div className="grid grid-cols-2 gap-3">
          <Input label="科目（可选）" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="408 / 数学 / 英语" maxLength={20} list="plan-subject-list" />
          <Input label="预计时长（分钟）" type="number" min="0" max="1440" value={estimatedMinutes} onChange={(e) => setEstimatedMinutes(e.target.value)} placeholder="如 60" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="计划日期" type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink-700">关联阶段目标</span>
            <select
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="h-[42px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm text-ink-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="">不关联</option>
              {(stageGoals || []).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs leading-relaxed text-ink-400">
          可以提前添加明天的任务；任务完成后会自动更新所关联阶段目标的进度。
        </p>
      </form>
    </Modal>
  );
}

export default function PlanPanel({ plan, loading = false, onReload }) {
  const toast = useToast();
  const [taskModal, setTaskModal] = useState(null);
  const [goalModal, setGoalModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState(null);
  const [busyGoalId, setBusyGoalId] = useState(null);
  const [rolling, setRolling] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const today = plan?.today || '';
  const tomorrow = plan?.tomorrow || '';
  const longTermGoals = plan?.longTermGoals || [];
  const stageGoals = plan?.stageGoals || [];
  const tasks = plan?.tasks || [];

  const stageMap = useMemo(() => {
    const map = {};
    for (const g of stageGoals) map[g.id] = g;
    return map;
  }, [stageGoals]);

  const groupedTasks = useMemo(() => {
    const overdue = [];
    const todayTasks = [];
    const tomorrowTasks = [];
    const later = [];
    for (const t of tasks) {
      if (t.planDate < today) overdue.push(t);
      else if (t.planDate === today) todayTasks.push(t);
      else if (t.planDate === tomorrow) tomorrowTasks.push(t);
      else later.push(t);
    }
    return { overdue, todayTasks, tomorrowTasks, later };
  }, [tasks, today, tomorrow]);

  const rolloverCount = groupedTasks.todayTasks.filter((t) => t.status !== 'done').length;

  const refresh = async () => { await onReload?.(); };

  const toggleTask = async (task) => {
    setBusyTaskId(task.id);
    try {
      await api.put(`/plans/tasks/${task.id}`, { status: task.status === 'done' ? 'todo' : 'done' });
      await refresh();
    } catch (err) {
      toast.error(err.response?.data?.error || '更新任务失败');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleRollover = async () => {
    setRolling(true);
    try {
      const res = await api.post('/plans/tasks/rollover', { fromDate: today });
      toast.success(res.data.moved > 0 ? `已把 ${res.data.moved} 项未完成任务顺延到明天` : '今天没有需要顺延的任务');
      await refresh();
    } catch (err) {
      toast.error(err.response?.data?.error || '顺延失败');
    } finally {
      setRolling(false);
    }
  };

  const quickGoalStatus = async (goal, status) => {
    setBusyGoalId(goal.id);
    try {
      await api.put(`/plans/goals/${goal.id}`, { status });
      await refresh();
    } catch (err) {
      toast.error(err.response?.data?.error || '更新目标失败');
    } finally {
      setBusyGoalId(null);
    }
  };

  const executeConfirm = async () => {
    if (!confirm) return;
    setConfirmLoading(true);
    try {
      if (confirm.type === 'task') {
        await api.delete(`/plans/tasks/${confirm.item.id}`);
        toast.success('任务已删除');
      } else {
        await api.delete(`/plans/goals/${confirm.item.id}`);
        toast.success('目标已删除');
      }
      setConfirm(null);
      await refresh();
    } catch (err) {
      toast.error(err.response?.data?.error || '删除失败');
    } finally {
      setConfirmLoading(false);
    }
  };

  const renderTask = (task) => {
    const done = task.status === 'done';
    const linked = task.goalId ? stageMap[task.goalId] : null;
    const focusPct = task.estimatedMinutes > 0
      ? Math.min(100, Math.round(((task.focusedSeconds || 0) / 60 / task.estimatedMinutes) * 100))
      : 0;
    return (
      <div key={task.id} className={cx('flex items-start gap-3 rounded-xl px-3 py-2.5 transition', done ? 'bg-cream/50' : 'bg-white hover:bg-cream/40')}>
        <button
          type="button"
          onClick={() => toggleTask(task)}
          disabled={busyTaskId === task.id}
          className={cx(
            'mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border transition',
            done ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent hover:border-brand-500'
          )}
          aria-label={done ? '标记为未完成' : '标记为已完成'}
        >
          <Icon name="check" className="h-3.5 w-3.5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className={cx('text-sm font-medium leading-snug', done ? 'text-ink-400 line-through' : 'text-ink-800')}>{task.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-400">
            {task.subject && <span className="rounded-md bg-brand-50 px-1.5 py-0.5 font-medium text-brand-700">{task.subject}</span>}
            {linked && (
              <span className="inline-flex items-center gap-1 text-ink-400">
                <Icon name="target" className="h-3 w-3" />{linked.title}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Icon name="clock" className="h-3 w-3" />
              {task.estimatedMinutes > 0 ? `预计 ${formatMinutes(task.estimatedMinutes)}` : '未设预计'}
              <span className="text-ink-200">·</span>
              已专注 {formatSeconds(task.focusedSeconds)}
            </span>
          </div>
          {task.estimatedMinutes > 0 && (task.focusedSeconds || 0) > 0 && (
            <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-ink-100">
              <div className={cx('h-full rounded-full', focusPct >= 100 ? 'bg-brand-600' : 'bg-amber-400')} style={{ width: `${focusPct}%` }} />
            </div>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => setTaskModal({ mode: 'edit', initial: task })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-white hover:text-brand-700" title="编辑任务" aria-label="编辑任务">
            <Icon name="edit" className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => setConfirm({ type: 'task', item: task })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-rose-50 hover:text-rose-600" title="删除任务" aria-label="删除任务">
            <Icon name="trash" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const renderTaskGroup = (title, list, emptyHint) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <h4 className="text-xs font-semibold text-ink-500">{title} <span className="font-normal text-ink-300">· {list.length} 项</span></h4>
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ink-200 px-3 py-3 text-center text-xs text-ink-300">{emptyHint}</p>
      ) : (
        <div className="space-y-1">{list.map(renderTask)}</div>
      )}
    </div>
  );

  const renderStageCard = (g, nested = false) => {
    const meta = STATUS_META[g.status] || STATUS_META.active;
    const overdue = g.daysLeft !== null && g.daysLeft < 0 && g.status === 'active';
    return (
      <div key={g.id} className={cx('rounded-2xl border border-ink-200/70 bg-white p-4', nested && 'bg-cream/35', g.status === 'abandoned' && 'opacity-60')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className={cx('text-sm font-semibold text-ink-900', g.status === 'completed' && 'line-through text-ink-400')}>{g.title}</h4>
              <Badge tone={meta.tone}>{meta.label}</Badge>
              {g.subject && <Badge tone="green">{g.subject}</Badge>}
            </div>
            {g.description && <p className="mt-1.5 text-xs leading-relaxed text-ink-500">{g.description}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-400">
              <span className={cx(overdue && 'font-medium text-rose-600')}>{countdownText(g.daysLeft)}</span>
              {g.deadline && <span>截止 {g.deadline}</span>}
              <span>{g.taskTotal > 0 ? `关联任务 ${g.taskDone}/${g.taskTotal}` : `手动进度 ${g.manualProgress ?? 0}%`}</span>
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-0.5">
            <button type="button" onClick={() => setTaskModal({ mode: 'create', defaultGoalId: g.id })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-brand-50 hover:text-brand-700" title="给这个阶段加每日任务" aria-label="加任务">
              <Icon name="plus" className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setGoalModal({ mode: 'edit', goalType: 'stage', initial: g })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-brand-50 hover:text-brand-700" title="编辑阶段目标" aria-label="编辑阶段目标">
              <Icon name="edit" className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => setConfirm({ type: 'goal', item: g })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-rose-50 hover:text-rose-600" title="删除阶段目标" aria-label="删除阶段目标">
              <Icon name="trash" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div className="flex-1"><ProgressBar value={g.progress} /></div>
          <span className="w-10 text-right text-xs font-semibold text-ink-700 tabular-nums">{g.progress}%</span>
        </div>
        {g.status === 'active' ? (
          <button type="button" disabled={busyGoalId === g.id} onClick={() => quickGoalStatus(g, 'completed')} className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline">
            <Icon name="checkCircle" className="h-3.5 w-3.5" />标记为已完成
          </button>
        ) : g.status === 'completed' ? (
          <button type="button" disabled={busyGoalId === g.id} onClick={() => quickGoalStatus(g, 'active')} className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-ink-400 hover:text-brand-700 hover:underline">
            <Icon name="rotateCcw" className="h-3.5 w-3.5" />重新进行
          </button>
        ) : null}
      </div>
    );
  };

  const standaloneStages = stageGoals.filter((g) => !g.parentId || !longTermGoals.some((l) => l.id === g.parentId));

  return (
    <div className="surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Icon name="target" className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight text-ink-900">我的学习计划</h3>
            <p className="mt-0.5 text-xs text-ink-400">
              {today ? `${today} · 仅自己可见` : '仅自己可见'} · 长期目标 → 阶段目标 → 每日任务
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setGoalModal({ mode: 'create', goalType: 'long_term' })}>
            <Icon name="plus" className="h-3.5 w-3.5" />长期目标
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setGoalModal({ mode: 'create', goalType: 'stage' })}>
            <Icon name="plus" className="h-3.5 w-3.5" />阶段目标
          </Button>
          <Button size="sm" onClick={() => setTaskModal({ mode: 'create' })}>
            <Icon name="plus" className="h-3.5 w-3.5" />每日任务
          </Button>
        </div>
      </div>

      {/* 每日任务 */}
      <div className="mt-5 rounded-2xl border border-ink-200/70 bg-cream/40 p-3.5 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
              <Icon name="checkCircle" className="h-4 w-4 text-brand-700" />每日任务
            </h3>
            <span className="text-xs text-ink-400">
              今天 {groupedTasks.todayTasks.filter((t) => t.status === 'done').length}/{groupedTasks.todayTasks.length} 已完成
            </span>
          </div>
          <div className="flex items-center gap-2">
            {rolloverCount > 0 && (
              <Button variant="secondary" size="xs" onClick={handleRollover} loading={rolling} title="把今天未完成的任务全部改到明天">
                <Icon name="arrowRight" className="h-3 w-3" />顺延未完成({rolloverCount})
              </Button>
            )}
            <button type="button" onClick={() => setShowCompleted((v) => !v)} className="text-[11px] text-ink-400 underline-offset-2 hover:text-ink-600 hover:underline">
              {showCompleted ? '收起已完成' : '显示已完成'}
            </button>
          </div>
        </div>

        {loading && !plan ? (
          <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/70" />)}</div>
        ) : (
          <div className="space-y-3">
            {groupedTasks.overdue.length > 0 && renderTaskGroup('已逾期', groupedTasks.overdue, '')}
            {renderTaskGroup(
              '今天',
              showCompleted ? groupedTasks.todayTasks : groupedTasks.todayTasks.filter((t) => t.status !== 'done'),
              '今天还没有任务，添加一件最想完成的小事吧'
            )}
            {groupedTasks.todayTasks.some((t) => t.status === 'done') && !showCompleted && (
              <p className="text-[11px] text-ink-300">今天已完成 {groupedTasks.todayTasks.filter((t) => t.status === 'done').length} 项（点击「显示已完成」查看）</p>
            )}
            {renderTaskGroup(
              '明天',
              showCompleted ? groupedTasks.tomorrowTasks : groupedTasks.tomorrowTasks.filter((t) => t.status !== 'done'),
              '明天暂时没有安排，可以提前加任务'
            )}
            {groupedTasks.later.length > 0 && renderTaskGroup('之后', groupedTasks.later, '')}
          </div>
        )}
      </div>

      {/* 长期目标 */}
      <div className="mt-5">
        <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-ink-800">
          <Icon name="flag" className="h-4 w-4 text-amber-700" />长期目标
          <span className="text-xs font-normal text-ink-400">· {longTermGoals.filter((g) => g.status === 'active').length} 个进行中</span>
        </h3>
        {longTermGoals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink-200 px-4 py-6 text-center">
            <p className="text-sm text-ink-500">还没有长期目标</p>
            <p className="mt-1 text-xs text-ink-400">比如「2028 考研上岸」，再拆成阶段目标和每日任务。</p>
            <Button variant="soft" size="sm" className="mt-3" onClick={() => setGoalModal({ mode: 'create', goalType: 'long_term' })}>
              <Icon name="plus" className="h-3.5 w-3.5" />创建第一个长期目标
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {longTermGoals.map((g) => {
              const meta = STATUS_META[g.status] || STATUS_META.active;
              const children = stageGoals.filter((s) => s.parentId === g.id);
              const overdue = g.daysLeft !== null && g.daysLeft < 0 && g.status === 'active';
              return (
                <div key={g.id} className={cx('rounded-2xl border border-ink-200/70 bg-white p-4', g.status === 'abandoned' && 'opacity-60')}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className={cx('text-[15px] font-semibold text-ink-900', g.status === 'completed' && 'text-ink-500')}>{g.title}</h4>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {g.subject && <Badge tone="green">{g.subject}</Badge>}
                      </div>
                      {g.description && <p className="mt-1.5 text-xs leading-relaxed text-ink-500">{g.description}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-400">
                        <span className={cx(overdue && 'font-medium text-rose-600')}>{countdownText(g.daysLeft)}</span>
                        {g.deadline && <span>目标日期 {g.deadline}</span>}
                        <span>
                          {g.stageCount > 0
                            ? `关联阶段 ${g.stageDone}/${g.stageCount} 已完成`
                            : `手动进度 ${g.manualProgress ?? 0}%`}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-0.5">
                      <button type="button" onClick={() => setGoalModal({ mode: 'edit', goalType: 'long_term', initial: g })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-brand-50 hover:text-brand-700" title="编辑长期目标" aria-label="编辑长期目标">
                        <Icon name="edit" className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => setConfirm({ type: 'goal', item: g })} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-300 transition hover:bg-rose-50 hover:text-rose-600" title="删除长期目标" aria-label="删除长期目标">
                        <Icon name="trash" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1"><ProgressBar value={g.progress} tone={g.status === 'completed' ? 'brand' : 'amber'} /></div>
                    <span className="w-10 text-right text-xs font-semibold text-ink-700 tabular-nums">{g.progress}%</span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    {g.status === 'active' && (
                      <button type="button" disabled={busyGoalId === g.id} onClick={() => quickGoalStatus(g, 'completed')} className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline">
                        <Icon name="checkCircle" className="h-3.5 w-3.5" />标记为已完成
                      </button>
                    )}
                    {g.status === 'completed' && (
                      <button type="button" disabled={busyGoalId === g.id} onClick={() => quickGoalStatus(g, 'active')} className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-400 hover:text-brand-700 hover:underline">
                        <Icon name="rotateCcw" className="h-3.5 w-3.5" />重新进行
                      </button>
                    )}
                  </div>
                  {children.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-ink-100 pt-3">
                      <p className="text-[11px] font-medium text-ink-400">阶段目标</p>
                      {children.map((s) => renderStageCard(s, true))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 独立阶段目标 */}
      {standaloneStages.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-ink-800">
            <Icon name="layers" className="h-4 w-4 text-brand-700" />独立阶段目标
          </h3>
          <div className="space-y-2.5">{standaloneStages.map((s) => renderStageCard(s))}</div>
        </div>
      )}

      <GoalModal
        open={Boolean(goalModal)}
        mode={goalModal?.mode}
        goalType={goalModal?.goalType}
        initial={goalModal?.initial}
        longTermGoals={longTermGoals}
        today={today}
        onClose={() => setGoalModal(null)}
        onSaved={refresh}
      />
      <TaskModal
        open={Boolean(taskModal)}
        mode={taskModal?.mode || 'create'}
        initial={taskModal?.initial ? { ...taskModal.initial, goalId: taskModal.initial.goalId || taskModal.defaultGoalId } : { goalId: taskModal?.defaultGoalId }}
        defaultDate={today}
        stageGoals={stageGoals}
        onClose={() => setTaskModal(null)}
        onSaved={refresh}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.type === 'task' ? '删除任务' : '删除目标'}
        description={
          confirm?.type === 'task'
            ? `确定删除任务「${confirm?.item?.title}」吗？已产生的专注记录会保留。`
            : confirm?.type === 'goal'
            ? `确定删除目标「${confirm?.item?.title}」吗？${confirm?.item?.goalType === 'long_term' ? '关联的阶段目标会保留但解除关联。' : '关联的每日任务会保留但解除关联。'}`
            : ''
        }
        confirmText="确认删除"
        loading={confirmLoading}
        onConfirm={executeConfirm}
        onCancel={() => { if (!confirmLoading) setConfirm(null); }}
      />
    </div>
  );
}
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import AppHeader from '../components/AppHeader';
import Icon from '../components/Icon';
import { Avatar, Button, Card, EmptyState, Input, SectionTitle, Skeleton } from '../components/ui';
import { useToast } from '../components/Toast';

// ==================== 北京时间（UTC+8）日期工具 ====================
function cstTodayStr() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function cstMonthStr() {
  return cstTodayStr().slice(0, 7);
}

function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMinutesShort(seconds) {
  const m = Math.floor(seconds / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} 小时 ${m % 60} 分钟` : `${m} 分钟`;
}

// 月历格子热力色（按当天专注分钟数分档）
function heatClass(seconds) {
  if (!seconds || seconds <= 0) return 'bg-ink-50 text-ink-300';
  const min = seconds / 60;
  if (min < 30) return 'bg-brand-100 text-brand-700';
  if (min < 60) return 'bg-brand-200 text-brand-800';
  if (min < 120) return 'bg-brand-400 text-white';
  return 'bg-brand-600 text-white';
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function greetingText() {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

const STAT_STYLES = {
  brand: { icon: 'barChart', iconCls: 'bg-brand-50 text-brand-700' },
  amber: { icon: 'calendar', iconCls: 'bg-amber-50 text-amber-700' },
  rose: { icon: 'flame', iconCls: 'bg-rose-50 text-rose-600' },
  sky: { icon: 'checkCircle', iconCls: 'bg-sky-50 text-sky-700' },
};

function StatTile({ tone = 'brand', label, value }) {
  const style = STAT_STYLES[tone] || STAT_STYLES.brand;
  return (
    <div className="surface flex items-center gap-3.5 p-4 sm:p-5">
      <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${style.iconCls}`}>
        <Icon name={style.icon} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-ink-400">{label}</p>
        <p className="mt-0.5 truncate text-lg font-bold tracking-tight text-ink-900 tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-9 w-64" />
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[86px] rounded-2xl" />)}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Skeleton className="h-[330px] rounded-2xl" />
          <Skeleton className="h-[360px] rounded-2xl" />
        </div>
        <div className="space-y-6 lg:col-span-4">
          <Skeleton className="h-[220px] rounded-2xl" />
          <Skeleton className="h-[260px] rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [dashboard, setDashboard] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joinDate, setJoinDate] = useState('');

  // 月历打卡
  const [calendarMonth, setCalendarMonth] = useState(cstMonthStr());
  const [calendarDays, setCalendarDays] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(true);

  // 周目标
  const [goalInput, setGoalInput] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalMsg, setGoalMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [dashRes, sessRes, meRes] = await Promise.all([
          api.get('/stats/dashboard'),
          api.get('/stats/sessions', { params: { limit: 10 } }),
          api.get('/auth/me'),
        ]);
        if (cancelled) return;
        setDashboard(dashRes.data);
        setSessions(sessRes.data.sessions);
        setJoinDate(meRes.data.user?.created_at || '');
        const goal = dashRes.data.weeklyGoalMinutes;
        setGoalInput(goal > 0 ? String(goal) : '');
      } catch (err) {
        if (!cancelled) setError('加载数据失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // 切换月份时重新拉取月历打卡数据
  useEffect(() => {
    let cancelled = false;
    async function loadCalendar() {
      setCalendarLoading(true);
      try {
        const res = await api.get('/stats/calendar', { params: { month: calendarMonth } });
        if (!cancelled) setCalendarDays(res.data.days || []);
      } catch (err) {
        if (!cancelled) setCalendarDays([]);
      } finally {
        if (!cancelled) setCalendarLoading(false);
      }
    }
    loadCalendar();
    return () => { cancelled = true; };
  }, [calendarMonth]);

  const handleSaveGoal = async (e) => {
    e.preventDefault();
    const raw = goalInput.trim();
    const minutes = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 10080) {
      setGoalMsg('请输入 0~10080 的分钟数（0 表示不设目标）');
      return;
    }
    setSavingGoal(true);
    setGoalMsg('');
    try {
      const res = await api.put('/stats/goal', { weeklyGoalMinutes: Math.floor(minutes) });
      setDashboard((prev) => (prev ? { ...prev, weeklyGoalMinutes: res.data.weeklyGoalMinutes } : prev));
      setGoalMsg('已保存');
      toast.success('周目标已保存');
      setTimeout(() => setGoalMsg(''), 2000);
    } catch (err) {
      const msg = err.response?.data?.error || '保存失败';
      setGoalMsg(msg);
      toast.error(msg);
    } finally {
      setSavingGoal(false);
    }
  };

  // 导出周报 PNG（纯前端 canvas 绘制，不依赖第三方库）
  const handleExportReport = () => {
    const dash = dashboard;
    if (!dash) return;
    const weekDays = dash.weekDays || [];
    const FONT = '"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
    const width = 900;
    const height = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 背景（暖白纸感）
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#F6F3EC');
    grad.addColorStop(1, '#FBF9F4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // 顶部装饰
    ctx.fillStyle = '#265C4B';
    roundRect(ctx, 60, 46, 36, 36, 11);
    ctx.fill();
    ctx.fillStyle = '#FBF7EE';
    ctx.beginPath();
    ctx.arc(78, 66, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E6A23C';
    ctx.beginPath();
    ctx.arc(78, 55, 3, 0, Math.PI * 2);
    ctx.fill();

    // 标题
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1F4A3D';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('虚拟自习室 · 专注周报', 112, 73);
    const startDate = weekDays[0]?.date || '';
    const endDate = weekDays[6]?.date || cstTodayStr();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7B7568';
    ctx.font = `18px ${FONT}`;
    ctx.fillText(`${startDate} ~ ${endDate}`, width / 2, 122);

    // ====== 卡片 1：用户 + 核心指标 ======
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 60, 160, 780, 230, 24);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1D1C19';
    ctx.font = `bold 28px ${FONT}`;
    ctx.fillText(`${user?.nickname || ''} 的本周专注`, 100, 212);

    const weekTotal = dash.weekTotalSeconds || 0;
    const weekMinutes = Math.floor(weekTotal / 60);
    const goalMin = dash.weeklyGoalMinutes || 0;
    const goalPct = goalMin > 0 ? Math.min(100, Math.round((weekMinutes / goalMin) * 100)) : 0;

    const metrics = [
      { label: '本周专注', value: formatMinutesShort(weekTotal), color: '#265C4B' },
      { label: '累计专注', value: dash.displayTotal || '0 分钟', color: '#438C73' },
      { label: '连续打卡', value: `${dash.streak || 0} 天`, color: '#B45309' },
      { label: '本周目标', value: goalMin > 0 ? `完成 ${goalPct}%` : '未设置', color: '#2F725D' },
    ];
    metrics.forEach((m, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = col === 0 ? 100 : 480;
      const y = 272 + row * 74;
      ctx.fillStyle = '#9E9789';
      ctx.font = `18px ${FONT}`;
      ctx.fillText(m.label, x, y);
      ctx.fillStyle = m.color;
      ctx.font = `bold 28px ${FONT}`;
      ctx.fillText(m.value, x, y + 34);
    });

    // ====== 卡片 2：本周柱状图 ======
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 60, 420, 780, 450, 24);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1D1C19';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('本周专注分布（分钟）', 100, 468);

    const chartX = 110;
    const chartY = 510;
    const chartW = 680;
    const chartH = 270;
    const maxSec = Math.max(...weekDays.map((d) => d.totalSeconds || 0), 0) || 1;
    // 基线
    ctx.strokeStyle = '#EFECE4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + chartH);
    ctx.lineTo(chartX + chartW, chartY + chartH);
    ctx.stroke();

    const slot = chartW / 7;
    const barW = 46;
    weekDays.forEach((d, i) => {
      const sec = d.totalSeconds || 0;
      const barH = sec > 0 ? Math.max(4, (sec / maxSec) * chartH) : 0;
      const x = chartX + i * slot + (slot - barW) / 2;
      const y = chartY + chartH - barH;
      if (barH > 0) {
        ctx.fillStyle = d.isToday ? '#D98B2B' : '#98C7B4';
        roundRect(ctx, x, y, barW, barH, 8);
        ctx.fill();
        ctx.fillStyle = '#5F5A50';
        ctx.font = `bold 15px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(sec / 60)}m`, x + barW / 2, y - 8);
      } else {
        ctx.fillStyle = '#C5BEB0';
        ctx.font = `14px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('0', x + barW / 2, chartY + chartH - 10);
      }
      ctx.fillStyle = d.isToday ? '#265C4B' : '#7B7568';
      ctx.font = `${d.isToday ? 'bold ' : ''}18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(d.isToday ? '今天' : `周${d.dayLabel}`, x + barW / 2, chartY + chartH + 34);
      ctx.fillStyle = '#9E9789';
      ctx.font = `14px ${FONT}`;
      ctx.fillText((d.date || '').slice(5), x + barW / 2, chartY + chartH + 58);
    });

    // ====== 卡片 3：周目标进度 ======
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 60, 900, 780, 180, 24);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1D1C19';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('本周目标进度', 100, 950);
    if (goalMin > 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7B7568';
      ctx.font = `18px ${FONT}`;
      ctx.fillText(`${weekMinutes} / ${goalMin} 分钟`, 800, 950);
      const barX = 100;
      const barY = 985;
      const barW = 700;
      const barH = 26;
      ctx.fillStyle = '#EFECE4';
      roundRect(ctx, barX, barY, barW, barH, 13);
      ctx.fill();
      if (goalPct > 0) {
        const fillW = Math.max(26, (barW * goalPct) / 100);
        const g2 = ctx.createLinearGradient(barX, 0, barX + barW, 0);
        g2.addColorStop(0, '#67A990');
        g2.addColorStop(1, '#265C4B');
        ctx.fillStyle = g2;
        roundRect(ctx, barX, barY, Math.min(barW, fillW), barH, 13);
        ctx.fill();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#46423B';
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(`${goalPct}%`, 450, 1045);
    } else {
      ctx.fillStyle = '#9E9789';
      ctx.font = `18px ${FONT}`;
      ctx.fillText('尚未设置周目标', 100, 1000);
    }

    // 页脚
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9E9789';
    ctx.font = `16px ${FONT}`;
    ctx.fillText(`生成时间：${cstTodayStr()} · 虚拟自习室`, width / 2, 1140);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `虚拟自习室周报-${endDate}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('周报图片已导出');
    }, 'image/png');
  };

  if (loading) {
    return (
      <div className="min-h-screen pb-20">
        <AppHeader active="home" />
        <HomeSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen pb-20">
        <AppHeader active="home" />
        <div className="mx-auto max-w-md px-4 py-24 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600">
            <Icon name="alertCircle" className="h-6 w-6" />
          </div>
          <p className="text-lg font-semibold text-ink-900">{error}</p>
          <p className="mt-1 text-sm text-ink-400">请检查服务是否正常运行，或刷新页面重试。</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={() => window.location.reload()}>刷新页面</Button>
            <Button onClick={() => navigate('/lobby')}>进入自习大厅</Button>
          </div>
        </div>
      </div>
    );
  }

  const dash = dashboard || {
    totalSeconds: 0, todaySeconds: 0, streak: 0, sessionCount: 0,
    displayTotal: '0 分钟', displayToday: '0 分钟',
    weekDays: [],
    focusHours: 0,
    weekTotalSeconds: 0,
    weeklyGoalMinutes: 0,
  };

  const formatJoinDate = joinDate
    ? new Date(joinDate).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
    : '未知';

  const todayLabel = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());

  // ====== 周目标进度 ======
  const weekMinutes = Math.floor((dash.weekTotalSeconds || 0) / 60);
  const goalMin = dash.weeklyGoalMinutes || 0;
  const goalPct = goalMin > 0 ? Math.min(100, Math.round((weekMinutes / goalMin) * 100)) : 0;

  // ====== 月历格子 ======
  const calMap = {};
  for (const d of calendarDays) calMap[d.date] = d.totalSeconds || 0;
  const [calY, calM] = calendarMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(calY, calM, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(calY, calM - 1, 1)).getUTCDay();
  const firstOffset = firstDow === 0 ? 6 : firstDow - 1; // 周一为第一列
  const calendarCells = [
    ...Array(firstOffset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => {
      const date = `${calendarMonth}-${String(i + 1).padStart(2, '0')}`;
      return { day: i + 1, date, seconds: calMap[date] || 0 };
    }),
  ];
  const monthTotalSeconds = calendarDays.reduce((s, d) => s + (d.totalSeconds || 0), 0);
  const todayStr = cstTodayStr();
  const hasWeekData = (dash.weekDays || []).some((d) => d.totalSeconds > 0);

  return (
    <div className="min-h-screen pb-20">
      <AppHeader active="home" />

      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-10">
        {/* 问候 */}
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div className="animate-slide-up">
            <p className="eyebrow">个人空间</p>
            <h1 className="mt-2 text-[28px] font-bold tracking-tight text-ink-900 sm:text-[34px]">
              {greetingText()}，{user?.nickname}
            </h1>
            <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-400">
              <Icon name="calendar" className="h-4 w-4" />
              {todayLabel}
              <span className="mx-1 text-ink-200">·</span>
              按自己的节奏来就好
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" size="md" onClick={() => navigate('/lobby', { state: { openCreate: true } })}>
              <Icon name="plus" className="h-4 w-4" />
              创建房间
            </Button>
            <Button size="md" onClick={() => navigate('/lobby')}>
              进入自习大厅
              <Icon name="arrowRight" className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 数据概览 */}
        <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile tone="brand" label="累计专注" value={dash.displayTotal} />
          <StatTile tone="amber" label="今日专注" value={dash.displayToday} />
          <StatTile tone="rose" label="连续打卡" value={dash.streak > 0 ? `${dash.streak} 天` : '0 天'} />
          <StatTile tone="sky" label="学习次数" value={`${dash.sessionCount} 次`} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* 左列 */}
          <div className="space-y-6 lg:col-span-8">
            {/* 本周柱状图 */}
            <Card className="animate-slide-up">
              <SectionTitle
                icon="barChart"
                title="本周专注"
                subtitle={hasWeekData ? '每天一点点，积累会自己说话' : '这一周还没有开始记录'}
                right={
                  <Button variant="secondary" size="sm" onClick={handleExportReport} title="把本周学习数据导出成一张图片">
                    <Icon name="download" className="h-3.5 w-3.5" />
                    导出周报
                  </Button>
                }
              />
              <div className="relative pt-6">
                {/* 背景网格线 */}
                <div className="pointer-events-none absolute inset-x-0 top-6 flex h-[168px] flex-col justify-between">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="border-t border-dashed border-ink-100" />
                  ))}
                </div>
                <div className="relative grid grid-cols-7 gap-2 sm:gap-3">
                  {(dash.weekDays || []).map((day) => {
                    const height = day.totalSeconds > 0
                      ? Math.max(5, (day.totalSeconds / Math.max(...(dash.weekDays || []).map((d) => d.totalSeconds), 1)) * 100)
                      : 0;
                    const hasData = day.totalSeconds > 0;
                    return (
                      <div key={day.date} className="flex min-w-0 flex-col items-center">
                        <span className={`mb-2 text-[10px] font-mono sm:text-[11px] ${hasData ? 'text-ink-600' : 'text-ink-300'}`}>
                          {hasData ? day.displayTime : '0'}
                        </span>
                        <div className="flex h-[140px] w-full items-end justify-center">
                          <div
                            className={`w-full max-w-[34px] rounded-lg transition-all duration-500 ${
                              day.isToday
                                ? hasData ? 'bg-amber-500 shadow-sm' : 'bg-amber-100'
                                : hasData ? 'bg-brand-300' : 'bg-ink-100'
                            }`}
                            style={{ height: hasData ? `${height}%` : '6px' }}
                            title={`${day.date}: ${day.displayTime}`}
                          />
                        </div>
                        <span className={`mt-3 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          day.isToday ? 'bg-brand-700 text-cream' : 'text-ink-400'
                        }`}>
                          {day.isToday ? '今天' : `周${day.dayLabel}`}
                        </span>
                        <span className="mt-1 hidden text-[10px] text-ink-300 sm:block">{(day.date || '').slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
                {!hasWeekData && (
                  <p className="mt-5 rounded-xl bg-cream px-4 py-3 text-center text-sm text-ink-400">
                    本周还没有专注记录，去大厅开一个番茄钟吧。
                  </p>
                )}
              </div>
            </Card>

            {/* 月历打卡 */}
            <Card className="animate-slide-up">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon name="calendar" className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-[15px] font-semibold tracking-tight text-ink-900">月历打卡</h3>
                    <p className="mt-0.5 text-xs text-ink-400">
                      {calY} 年 {calM} 月 · 本月 {monthTotalSeconds > 0 ? formatMinutesShort(monthTotalSeconds) : '0 分钟'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setCalendarMonth((m) => shiftMonth(m, -1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50"
                    title="上个月"
                  >
                    <Icon name="chevronLeft" className="h-4 w-4" />
                  </button>
                  <span className="min-w-[84px] text-center text-sm font-semibold text-ink-700">
                    {calY}.{String(calM).padStart(2, '0')}
                  </span>
                  <button
                    onClick={() => setCalendarMonth((m) => shiftMonth(m, 1))}
                    disabled={calendarMonth >= cstMonthStr()}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-35"
                    title="下个月"
                  >
                    <Icon name="chevronRight" className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-ink-400">
                {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`blank-${idx}`} className="aspect-square" />;
                  return (
                    <div
                      key={cell.date}
                      title={`${cell.date}：${cell.seconds > 0 ? formatMinutesShort(cell.seconds) : '未学习'}`}
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-medium transition ${heatClass(cell.seconds)} ${
                        cell.date === todayStr ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-white' : ''
                      }`}
                    >
                      <span className="leading-none">{cell.day}</span>
                      {cell.seconds > 0 && (
                        <span className="mt-1 text-[9px] leading-none opacity-80">{Math.round(cell.seconds / 60)}m</span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3 text-[11px] text-ink-400">
                <span>{calendarLoading ? '加载中...' : '颜色越深，当天专注越久'}</span>
                <span className="flex items-center gap-1.5">
                  少
                  <span className="h-3 w-3 rounded-md bg-ink-50" />
                  <span className="h-3 w-3 rounded-md bg-brand-100" />
                  <span className="h-3 w-3 rounded-md bg-brand-200" />
                  <span className="h-3 w-3 rounded-md bg-brand-400" />
                  <span className="h-3 w-3 rounded-md bg-brand-600" />
                  多
                </span>
              </div>
            </Card>

            {/* 最近记录 */}
            <Card padded={false} className="overflow-hidden animate-slide-up">
              <div className="px-5 pb-1 pt-5">
                <SectionTitle icon="clock" title="最近记录" subtitle="最近 10 次专注" />
              </div>
              {sessions.length === 0 ? (
                <EmptyState
                  icon="bookOpen"
                  title="还没有学习记录"
                  description="加入一个房间，开始第一段专注。"
                  action={<Button size="sm" onClick={() => navigate('/lobby')}>去大厅看看</Button>}
                />
              ) : (
                <div className="divide-y divide-ink-100/80">
                  {sessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-cream/60">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                          <Icon name="bookOpen" className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink-800">{s.roomName}</p>
                          <p className="mt-0.5 text-xs text-ink-400">
                            {new Date(s.startTime).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                            {' · '}
                            {new Date(s.startTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                      <span className="flex-shrink-0 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 tabular-nums">
                        {s.displayDuration}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* 右列 */}
          <div className="space-y-6 lg:col-span-4">
            {/* 个人卡片 */}
            <Card className="animate-slide-up">
              <div className="flex items-center gap-4">
                <Avatar nickname={user?.nickname} size="xl" className="rounded-2xl" />
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold tracking-tight text-ink-900">{user?.nickname}</p>
                  <p className="mt-1 text-xs text-ink-400">{formatJoinDate} 加入</p>
                  {dash.streak > 0 && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      <Icon name="flame" className="h-3 w-3" /> 已连续专注 {dash.streak} 天
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => navigate('/lobby')}
                  className="flex flex-col items-start gap-1 rounded-xl border border-ink-200 bg-white p-3 text-left transition hover:border-brand-200 hover:bg-brand-50/50"
                >
                  <Icon name="bookOpen" className="h-4 w-4 text-brand-700" />
                  <span className="text-xs font-medium text-ink-700">进入大厅</span>
                </button>
                <button
                  onClick={() => navigate('/lobby', { state: { openCreate: true } })}
                  className="flex flex-col items-start gap-1 rounded-xl border border-ink-200 bg-white p-3 text-left transition hover:border-brand-200 hover:bg-brand-50/50"
                >
                  <Icon name="plus" className="h-4 w-4 text-brand-700" />
                  <span className="text-xs font-medium text-ink-700">创建房间</span>
                </button>
              </div>
            </Card>

            {/* 周目标 */}
            <Card className="animate-slide-up">
              <SectionTitle icon="target" title="本周目标" subtitle="给自己一个温和的约束" />
              <div className="flex items-center gap-5">
                <div className="relative h-[108px] w-[108px] flex-shrink-0">
                  <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                    <circle cx="60" cy="60" r="50" fill="none" stroke="#EFECE4" strokeWidth="10" />
                    <circle
                      cx="60" cy="60" r="50" fill="none"
                      stroke={goalPct >= 100 ? '#D98B2B' : '#438C73'}
                      strokeWidth="10" strokeLinecap="round"
                      strokeDasharray="314"
                      strokeDashoffset={314 - (314 * Math.min(goalPct, 100)) / 100}
                      className="transition-all duration-700"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold tracking-tight text-ink-900 tabular-nums">
                      {goalMin > 0 ? `${goalPct}%` : '—'}
                    </span>
                    <span className="text-[10px] text-ink-400">已完成</span>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  {goalMin > 0 ? (
                    <>
                      <p className="text-sm font-semibold text-ink-800">
                        {weekMinutes} <span className="font-normal text-ink-400">/ {goalMin} 分钟</span>
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-400">
                        {goalPct >= 100
                          ? '本周目标已经完成，做得很棒。'
                          : `还差 ${Math.max(0, goalMin - weekMinutes)} 分钟达成`}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs leading-relaxed text-ink-400">
                      还没有设置目标。比如每周 600 分钟（10 小时）。
                    </p>
                  )}
                </div>
              </div>
              <form onSubmit={handleSaveGoal} className="mt-5 space-y-2.5">
                <Input
                  type="number"
                  min="0"
                  max="10080"
                  step="1"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="每周分钟数，如 600（0 = 不设）"
                  inputClassName="py-2 text-sm"
                  aria-label="每周目标分钟数"
                />
                <Button type="submit" variant="soft" size="sm" loading={savingGoal} className="w-full">
                  {savingGoal ? '保存中...' : '保存目标'}
                </Button>
              </form>
              {goalMsg && (
                <p className={`mt-2 text-xs ${goalMsg === '已保存' ? 'text-brand-700' : 'text-rose-600'}`}>{goalMsg}</p>
              )}
            </Card>

            {/* 小提示 */}
            <div className="rounded-2xl border border-dashed border-ink-300/80 bg-cream/50 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Icon name="sparkles" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink-800">专注小贴士</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-400">
                    开始前把手机放远一点，选一个 25 分钟番茄钟；结束后起身活动几分钟，再开始下一轮。
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
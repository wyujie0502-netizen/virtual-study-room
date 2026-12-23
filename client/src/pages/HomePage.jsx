import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import AppHeader from '../components/AppHeader';
import BottomNav from '../components/BottomNav';
import PlanPanel from '../components/PlanPanel';
import Icon, { cx } from '../components/Icon';
import { Avatar, Button, Card, EmptyState, Input, SectionTitle, Skeleton } from '../components/ui';
import { useToast } from '../components/Toast';

// ==================== 北京时间（UTC+8）日期工具 ====================
function cstTodayStr() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function cstMonthStr() { return cstTodayStr().slice(0, 7); }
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

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return; }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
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
    <div className="surface flex flex-col items-start gap-2 p-3.5 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-3.5 min-[480px]:p-5">
      <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl min-[480px]:h-10 min-[480px]:w-10 ${style.iconCls}`}>
        <Icon name={style.icon} className="h-4 w-4 min-[480px]:h-[18px] min-[480px]:w-[18px]" />
      </span>
      <div className="w-full min-w-0">
        <p className="text-xs text-ink-400">{label}</p>
        <p className="mt-0.5 truncate text-[15px] font-bold tracking-tight text-ink-900 tabular-nums min-[480px]:text-lg">{value}</p>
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
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[82px] rounded-2xl" />)}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Skeleton className="h-[420px] rounded-2xl" />
          <Skeleton className="h-[320px] rounded-2xl" />
        </div>
        <div className="space-y-6 lg:col-span-4">
          <Skeleton className="h-[220px] rounded-2xl" />
          <Skeleton className="h-[240px] rounded-2xl" />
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
  const [plan, setPlan] = useState(null);
  const [planLoading, setPlanLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joinDate, setJoinDate] = useState('');

  const [calendarMonth, setCalendarMonth] = useState(cstMonthStr());
  const [calendarDays, setCalendarDays] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(true);

  const [goalInput, setGoalInput] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalMsg, setGoalMsg] = useState('');
  const [sharingReport, setSharingReport] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [dashRes, sessRes, meRes, planRes] = await Promise.all([
        api.get('/stats/dashboard'),
        api.get('/stats/sessions', { params: { limit: 8 } }),
        api.get('/auth/me'),
        api.get('/plans'),
      ]);
      setDashboard(dashRes.data);
      setSessions(sessRes.data.sessions || []);
      setJoinDate(meRes.data.user?.created_at || '');
      setPlan(planRes.data);
      const goal = dashRes.data.weeklyGoalMinutes;
      setGoalInput(goal > 0 ? String(goal) : '');
      setError('');
    } catch (err) {
      if (!err.response) setError('加载数据失败，请检查服务是否正常运行');
    } finally {
      setLoading(false);
      setPlanLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const reloadPlan = useCallback(async () => {
    setPlanLoading(true);
    try {
      const [planRes, dashRes, sessRes] = await Promise.all([
        api.get('/plans'),
        api.get('/stats/dashboard'),
        api.get('/stats/sessions', { params: { limit: 8 } }),
      ]);
      setPlan(planRes.data);
      setDashboard(dashRes.data);
      setSessions(sessRes.data.sessions || []);
    } catch (err) {
      toast.error('刷新学习计划失败');
    } finally {
      setPlanLoading(false);
    }
  }, [toast]);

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

  const buildWeeklyReportBlob = () => new Promise((resolve) => {
    const dash = dashboard;
    if (!dash) return resolve(null);
    const weekDays = dash.weekDays || [];
    const FONT = '"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
    const width = 900;
    const height = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(null);

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#F6F3EC'); grad.addColorStop(1, '#FBF9F4');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#265C4B'; roundRect(ctx, 60, 46, 36, 36, 11); ctx.fill();
    ctx.fillStyle = '#FBF7EE'; ctx.beginPath(); ctx.arc(78, 66, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#E6A23C'; ctx.beginPath(); ctx.arc(78, 55, 3, 0, Math.PI * 2); ctx.fill();

    ctx.textAlign = 'left'; ctx.fillStyle = '#1F4A3D'; ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('虚拟自习室 · 专注周报', 112, 73);
    const startDate = weekDays[0]?.date || '';
    const endDate = weekDays[6]?.date || cstTodayStr();
    ctx.textAlign = 'center'; ctx.fillStyle = '#7B7568'; ctx.font = `18px ${FONT}`;
    ctx.fillText(`${startDate} ~ ${endDate}`, width / 2, 122);

    ctx.fillStyle = '#ffffff'; roundRect(ctx, 60, 160, 780, 230, 24); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = '#1D1C19'; ctx.font = `bold 28px ${FONT}`;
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
      const x = i % 2 === 0 ? 100 : 480;
      const y = 272 + Math.floor(i / 2) * 74;
      ctx.fillStyle = '#9E9789'; ctx.font = `18px ${FONT}`; ctx.fillText(m.label, x, y);
      ctx.fillStyle = m.color; ctx.font = `bold 28px ${FONT}`; ctx.fillText(m.value, x, y + 34);
    });

    ctx.fillStyle = '#ffffff'; roundRect(ctx, 60, 420, 780, 450, 24); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = '#1D1C19'; ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('本周专注分布（分钟）', 100, 468);
    const chartX = 110; const chartY = 510; const chartW = 680; const chartH = 270;
    const maxSec = Math.max(...weekDays.map((d) => d.totalSeconds || 0), 0) || 1;
    ctx.strokeStyle = '#EFECE4'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(chartX, chartY + chartH); ctx.lineTo(chartX + chartW, chartY + chartH); ctx.stroke();
    const slot = chartW / 7; const barW = 46;
    weekDays.forEach((d, i) => {
      const sec = d.totalSeconds || 0;
      const barH = sec > 0 ? Math.max(4, (sec / maxSec) * chartH) : 0;
      const x = chartX + i * slot + (slot - barW) / 2;
      const y = chartY + chartH - barH;
      if (barH > 0) {
        ctx.fillStyle = d.isToday ? '#D98B2B' : '#98C7B4';
        roundRect(ctx, x, y, barW, barH, 8); ctx.fill();
        ctx.fillStyle = '#5F5A50'; ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(sec / 60)}m`, x + barW / 2, y - 8);
      } else {
        ctx.fillStyle = '#C5BEB0'; ctx.font = `14px ${FONT}`; ctx.textAlign = 'center';
        ctx.fillText('0', x + barW / 2, chartY + chartH - 10);
      }
      ctx.fillStyle = d.isToday ? '#265C4B' : '#7B7568';
      ctx.font = `${d.isToday ? 'bold ' : ''}18px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(d.isToday ? '今天' : `周${d.dayLabel}`, x + barW / 2, chartY + chartH + 34);
      ctx.fillStyle = '#9E9789'; ctx.font = `14px ${FONT}`;
      ctx.fillText((d.date || '').slice(5), x + barW / 2, chartY + chartH + 58);
    });

    ctx.fillStyle = '#ffffff'; roundRect(ctx, 60, 900, 780, 180, 24); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = '#1D1C19'; ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('本周目标进度', 100, 950);
    if (goalMin > 0) {
      ctx.textAlign = 'right'; ctx.fillStyle = '#7B7568'; ctx.font = `18px ${FONT}`;
      ctx.fillText(`${weekMinutes} / ${goalMin} 分钟`, 800, 950);
      const barX = 100; const barY = 985; const barW = 700; const barH = 26;
      ctx.fillStyle = '#EFECE4'; roundRect(ctx, barX, barY, barW, barH, 13); ctx.fill();
      if (goalPct > 0) {
        const fillW = Math.max(26, (barW * goalPct) / 100);
        const g2 = ctx.createLinearGradient(barX, 0, barX + barW, 0);
        g2.addColorStop(0, '#67A990'); g2.addColorStop(1, '#265C4B');
        ctx.fillStyle = g2; roundRect(ctx, barX, barY, Math.min(barW, fillW), barH, 13); ctx.fill();
      }
      ctx.textAlign = 'center'; ctx.fillStyle = '#46423B'; ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(`${goalPct}%`, 450, 1045);
    } else {
      ctx.fillStyle = '#9E9789'; ctx.font = `18px ${FONT}`; ctx.fillText('尚未设置周目标', 100, 1000);
    }

    ctx.textAlign = 'center'; ctx.fillStyle = '#9E9789'; ctx.font = `16px ${FONT}`;
    ctx.fillText(`生成时间：${cstTodayStr()} · 虚拟自习室`, width / 2, 1140);

    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });

  // 周报分享：优先系统 Web Share（可带 PNG 文件），不支持时降级为下载图片
  const handleShareReport = async () => {
    if (!dashboard || sharingReport) return;
    setSharingReport(true);
    try {
      const blob = await buildWeeklyReportBlob();
      if (!blob) { toast.error('生成周报图片失败'); return; }
      const endDate = dashboard.weekDays?.[6]?.date || cstTodayStr();
      const filename = `虚拟自习室周报-${endDate}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      const weekMin = Math.floor((dashboard.weekTotalSeconds || 0) / 60);
      const canShareFiles = typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function'
        && navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: '我的专注周报',
            text: `本周专注了 ${weekMin} 分钟，连续打卡 ${dashboard.streak || 0} 天。`,
          });
          toast.success('周报已调起系统分享');
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
          // 分享失败则继续走下载降级
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('当前浏览器不支持系统分享，已下载周报图片');
    } finally {
      setSharingReport(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen pb-24 md:pb-20">
        <AppHeader active="home" />
        <HomeSkeleton />
        <BottomNav active="home" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen pb-24 md:pb-20">
        <AppHeader active="home" />
        <div className="mx-auto max-w-md px-4 py-24 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600">
            <Icon name="alertCircle" className="h-6 w-6" />
          </div>
          <p className="text-lg font-semibold text-ink-900">{error}</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={() => window.location.reload()}>刷新页面</Button>
            <Button onClick={() => navigate('/lobby')}>进入自习大厅</Button>
          </div>
        </div>
        <BottomNav active="home" />
      </div>
    );
  }

  const dash = dashboard || {
    totalSeconds: 0, todaySeconds: 0, streak: 0, sessionCount: 0,
    displayTotal: '0 分钟', displayToday: '0 分钟', weekDays: [], weekTotalSeconds: 0,
    weeklyGoalMinutes: 0, subjectStats: [],
  };
  const formatJoinDate = joinDate
    ? new Date(joinDate).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
    : '未知';
  const todayLabel = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  const weekMinutes = Math.floor((dash.weekTotalSeconds || 0) / 60);
  const goalMin = dash.weeklyGoalMinutes || 0;
  const goalPct = goalMin > 0 ? Math.min(100, Math.round((weekMinutes / goalMin) * 100)) : 0;

  const calMap = {};
  for (const d of calendarDays) calMap[d.date] = d.totalSeconds || 0;
  const [calY, calM] = calendarMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(calY, calM, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(calY, calM - 1, 1)).getUTCDay();
  const firstOffset = firstDow === 0 ? 6 : firstDow - 1;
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
  const maxWeekSeconds = Math.max(...(dash.weekDays || []).map((d) => d.totalSeconds), 1);
  const subjectStats = dash.subjectStats || [];

  return (
    <div className="min-h-screen pb-24 md:pb-20">
      <AppHeader active="home" />

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-10">
        {/* 问候 */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="animate-slide-up">
            <p className="eyebrow">个人空间</p>
            <h1 className="mt-2 text-[26px] font-bold tracking-tight text-ink-900 sm:text-[34px]">
              {greetingText()}，{user?.nickname}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-ink-400">
              <Icon name="calendar" className="h-4 w-4" />
              {todayLabel}
              <span className="mx-1 text-ink-200">·</span>
              按自己的节奏来就好
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" size="md" onClick={() => navigate('/lobby', { state: { openCreate: true } })}>
              <Icon name="plus" className="h-4 w-4" />创建房间
            </Button>
            <Button size="md" onClick={() => navigate('/lobby')}>
              进入自习大厅<Icon name="arrowRight" className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 数据概览 */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-7 lg:grid-cols-4">
          <StatTile tone="brand" label="累计专注" value={dash.displayTotal} />
          <StatTile tone="amber" label="今日专注" value={dash.displayToday} />
          <StatTile tone="rose" label="连续打卡" value={dash.streak > 0 ? `${dash.streak} 天` : '0 天'} />
          <StatTile tone="sky" label="学习次数" value={`${dash.sessionCount} 次`} />
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-12">
          {/* 左列：学习计划 + 周图 + 月历 */}
          <div className="space-y-5 lg:col-span-8">
            <PlanPanel plan={plan} loading={planLoading} onReload={reloadPlan} />

            <Card className="animate-slide-up">
              <SectionTitle
                icon="barChart"
                title="本周专注"
                subtitle={hasWeekData ? '每天一点点，积累会自己说话' : '这一周还没有开始记录'}
                right={
                  <Button variant="secondary" size="sm" onClick={handleShareReport} loading={sharingReport} title="优先调起系统分享，不支持时下载 PNG">
                    <Icon name="share" className="h-3.5 w-3.5" />分享周报
                  </Button>
                }
              />
              <div className="relative pt-6">
                <div className="pointer-events-none absolute inset-x-0 top-6 flex h-[168px] flex-col justify-between">
                  {[0, 1, 2, 3].map((i) => <div key={i} className="border-t border-dashed border-ink-100" />)}
                </div>
                <div className="relative grid grid-cols-7 gap-2 sm:gap-3">
                  {(dash.weekDays || []).map((day) => {
                    const height = day.totalSeconds > 0 ? Math.max(5, (day.totalSeconds / maxWeekSeconds) * 100) : 0;
                    const hasData = day.totalSeconds > 0;
                    return (
                      <div key={day.date} className="flex min-w-0 flex-col items-center">
                        <span className={`mb-2 text-[10px] font-mono sm:text-[11px] ${hasData ? 'text-ink-600' : 'text-ink-300'}`}>
                          {hasData ? day.displayTime : '0'}
                        </span>
                        <div className="flex h-[140px] w-full items-end justify-center">
                          <div
                            className={cx(
                              'w-full max-w-[34px] rounded-lg transition-all duration-500',
                              day.isToday ? (hasData ? 'bg-amber-500 shadow-sm' : 'bg-amber-100') : hasData ? 'bg-brand-300' : 'bg-ink-100'
                            )}
                            style={{ height: hasData ? `${height}%` : '6px' }}
                            title={`${day.date}: ${day.displayTime}`}
                          />
                        </div>
                        <span className={cx('mt-3 rounded-full px-2 py-0.5 text-[11px] font-medium', day.isToday ? 'bg-brand-700 text-cream' : 'text-ink-400')}>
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
                <p className="mt-4 text-center text-[11px] text-ink-300">
                  支持系统分享时会直接调起分享面板，否则自动下载 PNG 图片
                </p>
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
                  <button onClick={() => setCalendarMonth((m) => shiftMonth(m, -1))} className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50" title="上个月">
                    <Icon name="chevronLeft" className="h-4 w-4" />
                  </button>
                  <span className="min-w-[84px] text-center text-sm font-semibold text-ink-700">
                    {calY}.{String(calM).padStart(2, '0')}
                  </span>
                  <button onClick={() => setCalendarMonth((m) => shiftMonth(m, 1))} disabled={calendarMonth >= cstMonthStr()} className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-35" title="下个月">
                    <Icon name="chevronRight" className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-ink-400">
                {['一', '二', '三', '四', '五', '六', '日'].map((d) => <div key={d} className="py-1">{d}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`blank-${idx}`} className="aspect-square" />;
                  return (
                    <div
                      key={cell.date}
                      title={`${cell.date}：${cell.seconds > 0 ? formatMinutesShort(cell.seconds) : '未学习'}`}
                      className={`flex aspect-square flex-col items-center justify-center rounded-xl text-xs font-medium transition ${heatClass(cell.seconds)} ${
                        cell.date === todayStr ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-white' : ''
                      }`}
                    >
                      <span className="leading-none">{cell.day}</span>
                      {cell.seconds > 0 && <span className="mt-1 text-[9px] leading-none opacity-80">{Math.round(cell.seconds / 60)}m</span>}
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3 text-[11px] text-ink-400">
                <span>{calendarLoading ? '加载中...' : '颜色越深，当天专注越久'}</span>
                <span className="flex items-center gap-1.5">
                  少
                  <span className="h-3 w-3 rounded-md bg-ink-50" /><span className="h-3 w-3 rounded-md bg-brand-100" />
                  <span className="h-3 w-3 rounded-md bg-brand-200" /><span className="h-3 w-3 rounded-md bg-brand-400" />
                  <span className="h-3 w-3 rounded-md bg-brand-600" />多
                </span>
              </div>
            </Card>
          </div>

          {/* 右列：个人卡片 + 周目标 + 科目占比 + 最近记录 */}
          <div className="space-y-5 lg:col-span-4">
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
              <button
                type="button"
                onClick={async () => {
                  try { await copyText(user?.friend_code || ''); toast.success('好友码已复制'); }
                  catch { toast.error('复制失败'); }
                }}
                className="mt-4 flex w-full items-center justify-between rounded-xl border border-ink-200/70 bg-cream/60 px-3.5 py-2.5 text-left transition hover:border-brand-200"
              >
                <span>
                  <span className="block text-[11px] text-ink-400">我的好友码</span>
                  <span className="mt-0.5 block font-mono text-base font-bold tracking-[0.2em] text-brand-800">{user?.friend_code || '------'}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-700"><Icon name="link" className="h-3.5 w-3.5" />复制</span>
              </button>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <button onClick={() => navigate('/lobby')} className="flex flex-col items-center gap-1 rounded-xl border border-ink-200 bg-white px-2 py-2.5 text-xs font-medium text-ink-700 transition hover:border-brand-200 hover:bg-brand-50/50">
                  <Icon name="bookOpen" className="h-4 w-4 text-brand-700" />进入大厅
                </button>
                <button onClick={() => navigate('/friends')} className="flex flex-col items-center gap-1 rounded-xl border border-ink-200 bg-white px-2 py-2.5 text-xs font-medium text-ink-700 transition hover:border-brand-200 hover:bg-brand-50/50">
                  <Icon name="users" className="h-4 w-4 text-brand-700" />好友
                </button>
                <button onClick={() => navigate('/lobby', { state: { openCreate: true } })} className="flex flex-col items-center gap-1 rounded-xl border border-ink-200 bg-white px-2 py-2.5 text-xs font-medium text-ink-700 transition hover:border-brand-200 hover:bg-brand-50/50">
                  <Icon name="plus" className="h-4 w-4 text-brand-700" />创建房间
                </button>
              </div>
            </Card>

            <Card className="animate-slide-up">
              <SectionTitle icon="target" title="本周目标" subtitle="给自己一个温和的约束" />
              <div className="flex items-center gap-5">
                <div className="relative h-[108px] w-[108px] flex-shrink-0">
                  <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                    <circle cx="60" cy="60" r="50" fill="none" stroke="#EFECE4" strokeWidth="10" />
                    <circle cx="60" cy="60" r="50" fill="none" stroke={goalPct >= 100 ? '#D98B2B' : '#438C73'} strokeWidth="10" strokeLinecap="round" strokeDasharray="314" strokeDashoffset={314 - (314 * Math.min(goalPct, 100)) / 100} className="transition-all duration-700" />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold tracking-tight text-ink-900 tabular-nums">{goalMin > 0 ? `${goalPct}%` : '—'}</span>
                    <span className="text-[10px] text-ink-400">已完成</span>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  {goalMin > 0 ? (
                    <>
                      <p className="text-sm font-semibold text-ink-800">{weekMinutes} <span className="font-normal text-ink-400">/ {goalMin} 分钟</span></p>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-400">
                        {goalPct >= 100 ? '本周目标已经完成，做得很棒。' : `还差 ${Math.max(0, goalMin - weekMinutes)} 分钟达成`}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs leading-relaxed text-ink-400">还没有设置目标。比如每周 600 分钟（10 小时）。</p>
                  )}
                </div>
              </div>
              <form onSubmit={handleSaveGoal} className="mt-5 space-y-2.5">
                <Input type="number" min="0" max="10080" step="1" value={goalInput} onChange={(e) => setGoalInput(e.target.value)} placeholder="每周分钟数，如 600（0 = 不设）" inputClassName="py-2 text-sm" aria-label="每周目标分钟数" />
                <Button type="submit" variant="soft" size="sm" loading={savingGoal} className="w-full">{savingGoal ? '保存中...' : '保存目标'}</Button>
              </form>
              {goalMsg && <p className={`mt-2 text-xs ${goalMsg === '已保存' ? 'text-brand-700' : 'text-rose-600'}`}>{goalMsg}</p>}
            </Card>

            {/* 各科专注时长占比 */}
            <Card className="animate-slide-up">
              <SectionTitle icon="layers" title="本周科目分布" subtitle="开始专注时选择或填写任务科目，这里会自动统计" />
              {subjectStats.length === 0 ? (
                <p className="rounded-xl bg-cream px-3.5 py-4 text-center text-xs text-ink-400">本周还没有带科目的专注记录</p>
              ) : (
                <div className="space-y-3">
                  {subjectStats.map((s) => (
                    <div key={s.subject}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-ink-700">{s.subject}</span>
                        <span className="text-ink-400">{s.displayTime} · {s.percent}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                        <div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${Math.max(2, s.percent)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card padded={false} className="overflow-hidden animate-slide-up">
              <div className="px-5 pb-1 pt-5">
                <SectionTitle icon="clock" title="最近记录" subtitle="最近几次专注（含当时在做的事）" />
              </div>
              {sessions.length === 0 ? (
                <EmptyState icon="bookOpen" title="还没有学习记录" description="加入一个房间，开始第一段专注。" action={<Button size="sm" onClick={() => navigate('/lobby')}>去大厅看看</Button>} />
              ) : (
                <div className="divide-y divide-ink-100/80">
                  {sessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-4 px-5 py-3 transition hover:bg-cream/60">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                          <Icon name="bookOpen" className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink-800">{s.activity || s.taskTitle || s.roomName}</p>
                          <p className="mt-0.5 truncate text-xs text-ink-400">
                            {s.subject ? `${s.subject} · ` : ''}{s.roomName}
                            {' · '}
                            {new Date(s.startTime).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                            {' '}
                            {new Date(s.startTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                      <span className="flex-shrink-0 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 tabular-nums">{s.displayDuration}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </main>

      <BottomNav active="home" />
    </div>
  );
}
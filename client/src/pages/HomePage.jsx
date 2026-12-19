import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

// 昵称首字母头像色
function avatarColor(nickname) {
  const colors = [
    'from-blue-400 to-blue-600', 'from-purple-400 to-purple-600',
    'from-pink-400 to-pink-600', 'from-indigo-400 to-indigo-600',
    'from-teal-400 to-teal-600', 'from-orange-400 to-orange-600',
    'from-cyan-400 to-cyan-600', 'from-rose-400 to-rose-600',
  ];
  let hash = 0;
  for (let i = 0; i < (nickname || '').length; i++) {
    hash = nickname.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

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
  if (!seconds || seconds <= 0) return 'bg-gray-100 text-gray-400';
  const min = seconds / 60;
  if (min < 30) return 'bg-emerald-100 text-emerald-700';
  if (min < 60) return 'bg-emerald-200 text-emerald-800';
  if (min < 120) return 'bg-emerald-400 text-white';
  return 'bg-emerald-600 text-white';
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

export default function HomePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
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

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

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
      setTimeout(() => setGoalMsg(''), 2000);
    } catch (err) {
      setGoalMsg(err.response?.data?.error || '保存失败');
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

    // 背景
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#eef2ff');
    grad.addColorStop(1, '#f8fafc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // 标题
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4338ca';
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText('虚拟自习室 · 周报', width / 2, 82);
    const startDate = weekDays[0]?.date || '';
    const endDate = weekDays[6]?.date || cstTodayStr();
    ctx.fillStyle = '#64748b';
    ctx.font = `20px ${FONT}`;
    ctx.fillText(`${startDate} ~ ${endDate}`, width / 2, 122);

    // ====== 卡片 1：用户 + 核心指标 ======
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 60, 160, 780, 230, 24);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1e293b';
    ctx.font = `bold 28px ${FONT}`;
    ctx.fillText(`👋 ${user?.nickname || ''}`, 100, 212);

    const weekTotal = dash.weekTotalSeconds || 0;
    const weekMinutes = Math.floor(weekTotal / 60);
    const goalMin = dash.weeklyGoalMinutes || 0;
    const goalPct = goalMin > 0 ? Math.min(100, Math.round((weekMinutes / goalMin) * 100)) : 0;

    const metrics = [
      { label: '本周专注', value: formatMinutesShort(weekTotal), color: '#4f46e5' },
      { label: '累计专注', value: dash.displayTotal || '0 分钟', color: '#0284c7' },
      { label: '连续打卡', value: `${dash.streak || 0} 天`, color: '#dc2626' },
      { label: '本周目标', value: goalMin > 0 ? `完成 ${goalPct}%` : '未设置', color: '#059669' },
    ];
    metrics.forEach((m, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = col === 0 ? 100 : 480;
      const y = 272 + row * 74;
      ctx.fillStyle = '#94a3b8';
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
    ctx.fillStyle = '#1e293b';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('本周专注分布（分钟）', 100, 468);

    const chartX = 110;
    const chartY = 510;
    const chartW = 680;
    const chartH = 270;
    const maxSec = Math.max(...weekDays.map((d) => d.totalSeconds || 0), 1);
    // 基线
    ctx.strokeStyle = '#e2e8f0';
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
        ctx.fillStyle = d.isToday ? '#6366f1' : '#a5b4fc';
        roundRect(ctx, x, y, barW, barH, 8);
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.font = `bold 15px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(sec / 60)}m`, x + barW / 2, y - 8);
      } else {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `14px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('0', x + barW / 2, chartY + chartH - 10);
      }
      ctx.fillStyle = d.isToday ? '#4f46e5' : '#64748b';
      ctx.font = `${d.isToday ? 'bold ' : ''}18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(d.isToday ? '今天' : `周${d.dayLabel}`, x + barW / 2, chartY + chartH + 34);
      ctx.fillStyle = '#94a3b8';
      ctx.font = `14px ${FONT}`;
      ctx.fillText((d.date || '').slice(5), x + barW / 2, chartY + chartH + 58);
    });

    // ====== 卡片 3：周目标进度 ======
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 60, 900, 780, 180, 24);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1e293b';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('本周目标进度', 100, 950);
    if (goalMin > 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748b';
      ctx.font = `18px ${FONT}`;
      ctx.fillText(`${weekMinutes} / ${goalMin} 分钟`, 800, 950);
      const barX = 100;
      const barY = 985;
      const barW = 700;
      const barH = 26;
      ctx.fillStyle = '#e2e8f0';
      roundRect(ctx, barX, barY, barW, barH, 13);
      ctx.fill();
      if (goalPct > 0) {
        const fillW = Math.max(26, (barW * goalPct) / 100);
        const g2 = ctx.createLinearGradient(barX, 0, barX + barW, 0);
        g2.addColorStop(0, '#34d399');
        g2.addColorStop(1, '#0d9488');
        ctx.fillStyle = g2;
        roundRect(ctx, barX, barY, Math.min(barW, fillW), barH, 13);
        ctx.fill();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(`${goalPct}%`, 450, 1045);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `18px ${FONT}`;
      ctx.fillText('尚未设置周目标', 100, 1000);
    }

    // 页脚
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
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
    }, 'image/png');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-500">{error}</p>
          <button onClick={() => navigate('/lobby')} className="mt-4 text-primary-600 hover:underline">返回大厅</button>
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

  const maxWeekSec = Math.max(...(dash.weekDays || []).map(d => d.totalSeconds), 1);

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

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* ====== 顶部个人卡片 ====== */}
      <div className="bg-gradient-to-br from-primary-600 via-primary-700 to-indigo-800 text-white">
        <div className="max-w-2xl mx-auto px-6 pt-8 pb-10">
          {/* 顶部操作栏 */}
          <div className="flex justify-between items-start mb-6">
            <button onClick={() => navigate('/lobby')} className="text-white/70 hover:text-white text-sm flex items-center gap-1 transition">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              自习室
            </button>
            <div className="flex gap-3">
              <button onClick={handleLogout} className="text-white/60 hover:text-white text-sm transition">
                退出登录
              </button>
            </div>
          </div>

          {/* 头像 + 昵称 */}
          <div className="flex items-center gap-4">
            <div className={`w-16 h-16 rounded-full bg-gradient-to-br ${avatarColor(user?.nickname)} flex items-center justify-center text-white text-2xl font-bold shadow-lg ring-4 ring-white/20`}>
              {(user?.nickname || '?').charAt(0).toUpperCase()}
            </div>
            <div>
              <h1 className="text-2xl font-bold">{user?.nickname}</h1>
              <p className="text-white/60 text-sm mt-1">📅 {formatJoinDate} 加入</p>
            </div>
          </div>
        </div>
      </div>

      {/* ====== 快捷入口 ====== */}
      <div className="max-w-2xl mx-auto px-6 -mt-5">
        <div className="bg-white rounded-2xl shadow-lg p-1 grid grid-cols-3">
          <QuickAction icon="🏠" label="自习大厅" onClick={() => navigate('/lobby')} />
          <QuickAction icon="➕" label="创建房间" onClick={() => navigate('/lobby', { state: { openCreate: true } })} />
          <QuickAction icon="📖" label="开始专注" onClick={() => navigate('/lobby')} />
        </div>
      </div>

      {/* ====== 数据概览 ====== */}
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">学习概览</h2>
        <div className="grid grid-cols-2 gap-3">
          <StatTile icon="📊" label="累计专注" value={dash.displayTotal} color="text-primary-600" bg="bg-primary-50" />
          <StatTile icon="📅" label="今日专注" value={dash.displayToday} color="text-amber-600" bg="bg-amber-50" />
          <StatTile icon="🔥" label="连续天数" value={dash.streak > 0 ? `${dash.streak} 天` : '0 天'} color="text-red-600" bg="bg-red-50" />
          <StatTile icon="✅" label="学习次数" value={`${dash.sessionCount} 次`} color="text-emerald-600" bg="bg-emerald-50" />
        </div>
      </div>

      {/* ====== 本周热力图 ====== */}
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">本周学习</h2>
          <button
            onClick={handleExportReport}
            className="text-xs px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-primary-600 hover:bg-primary-50 hover:border-primary-200 transition font-medium"
            title="把本周学习数据导出成一张图片，适合发朋友圈/群打卡"
          >
            📤 导出周报图片
          </button>
        </div>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="grid grid-cols-7 gap-2">
            {(dash.weekDays || []).map((day) => {
              const height = Math.max(6, (day.totalSeconds / maxWeekSec) * 100);
              const hasData = day.totalSeconds > 0;
              return (
                <div key={day.date} className="flex flex-col items-center gap-1.5">
                  <div className="w-full flex items-end justify-center" style={{ minHeight: '110px' }}>
                    <div
                      className={`w-full max-w-[32px] rounded-t-md transition-all duration-500 ${
                        day.isToday
                          ? hasData ? 'bg-primary-500 shadow-sm' : 'bg-primary-100'
                          : hasData ? 'bg-primary-300' : 'bg-gray-100'
                      }`}
                      style={{ height: `${height}px` }}
                      title={`${day.date}: ${day.displayTime}`}
                    />
                  </div>
                  <span className={`text-xs font-mono ${hasData ? 'text-gray-600 font-medium' : 'text-gray-300'}`}>
                    {day.displayTime}
                  </span>
                  <span className={`text-xs font-medium ${
                    day.isToday ? 'text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full' : 'text-gray-400'
                  }`}>
                    {day.isToday ? '今天' : `周${day.dayLabel}`}
                  </span>
                </div>
              );
            })}
          </div>
          {(dash.weekDays || []).every(d => d.totalSeconds === 0) && (
            <p className="text-center text-gray-400 text-sm mt-2">本周还没有专注记录，快去自习吧！</p>
          )}
        </div>
      </div>

      {/* ====== 本周目标 ====== */}
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">本周目标</h2>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-700">🎯 周专注目标</span>
            <span className="text-xs text-gray-400">
              {goalMin > 0 ? `本周 ${weekMinutes} / ${goalMin} 分钟` : '未设置'}
            </span>
          </div>
          {goalMin > 0 ? (
            <>
              <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-emerald-400 to-teal-500 h-2.5 rounded-full transition-all"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-2">
                {goalPct >= 100
                  ? '🎉 本周目标已完成！'
                  : `已完成 ${goalPct}%，还差 ${Math.max(0, goalMin - weekMinutes)} 分钟达成`}
              </p>
            </>
          ) : (
            <p className="text-xs text-gray-400">给自己定个每周专注目标吧，比如每周 600 分钟（10 小时）。</p>
          )}
          <form onSubmit={handleSaveGoal} className="mt-3 flex items-center gap-2">
            <input
              type="number"
              min="0"
              max="10080"
              step="1"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="每周目标分钟数，如 600（0 = 不设）"
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 outline-none"
            />
            <button
              type="submit"
              disabled={savingGoal}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 transition"
            >
              {savingGoal ? '保存中...' : '保存目标'}
            </button>
          </form>
          {goalMsg && (
            <p className={`text-xs mt-1.5 ${goalMsg === '已保存' ? 'text-emerald-600' : 'text-red-500'}`}>{goalMsg}</p>
          )}
        </div>
      </div>

      {/* ====== 月历打卡 ====== */}
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">月历打卡</h2>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-3">
            <button
              onClick={() => setCalendarMonth((m) => shiftMonth(m, -1))}
              className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500 transition flex items-center justify-center"
              title="上个月"
            >
              ‹
            </button>
            <div className="text-sm font-semibold text-gray-700">
              {calY} 年 {calM} 月
              <span className="ml-2 text-xs font-normal text-gray-400">
                本月 {monthTotalSeconds > 0 ? formatMinutesShort(monthTotalSeconds) : '0 分钟'}
              </span>
            </div>
            <button
              onClick={() => setCalendarMonth((m) => shiftMonth(m, 1))}
              disabled={calendarMonth >= cstMonthStr()}
              className="w-8 h-8 rounded-lg hover:bg-gray-100 text-gray-500 transition flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed"
              title="下个月"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs text-gray-400 mb-1.5">
            {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`blank-${idx}`} />;
              return (
                <div
                  key={cell.date}
                  title={`${cell.date}：${cell.seconds > 0 ? formatMinutesShort(cell.seconds) : '未学习'}`}
                  className={`aspect-square rounded-lg flex flex-col items-center justify-center text-xs font-medium transition ${heatClass(cell.seconds)} ${
                    cell.date === todayStr ? 'ring-2 ring-primary-400 ring-offset-1' : ''
                  }`}
                >
                  <span>{cell.day}</span>
                  {cell.seconds > 0 && (
                    <span className="text-[10px] opacity-80 leading-none mt-0.5">{Math.round(cell.seconds / 60)}m</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between mt-3 text-[11px] text-gray-400">
            <span>{calendarLoading ? '加载中...' : '颜色越深，当天专注越久'}</span>
            <span className="flex items-center gap-1">
              少
              <i className="w-3 h-3 rounded bg-gray-100 inline-block" />
              <i className="w-3 h-3 rounded bg-emerald-100 inline-block" />
              <i className="w-3 h-3 rounded bg-emerald-200 inline-block" />
              <i className="w-3 h-3 rounded bg-emerald-400 inline-block" />
              <i className="w-3 h-3 rounded bg-emerald-600 inline-block" />
              多
            </span>
          </div>
        </div>
      </div>

      {/* ====== 最近记录 ====== */}
      <div className="max-w-2xl mx-auto px-6 mt-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">最近记录</h2>
        </div>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {sessions.length === 0 ? (
            <div className="text-center py-10">
              <div className="text-4xl mb-2">📝</div>
              <p className="text-gray-400">还没有学习记录</p>
              <p className="text-gray-300 text-sm mt-1">加入房间开始专注吧！</p>
            </div>
          ) : (
            sessions.map((s, i) => (
              <div key={s.id} className={`flex items-center justify-between p-4 hover:bg-gray-50 transition ${i !== 0 ? 'border-t border-gray-50' : ''}`}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary-100 text-primary-600 rounded-full flex items-center justify-center flex-shrink-0">
                    <span className="text-sm">📖</span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-700 truncate">{s.roomName}</p>
                    <p className="text-xs text-gray-400">
                      {new Date(s.startTime).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                      {' · '}
                      {new Date(s.startTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-primary-600 tabular-nums ml-3 flex-shrink-0">{s.displayDuration}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// 快捷入口
function QuickAction({ icon, label, onClick }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1 py-3 rounded-xl hover:bg-gray-50 transition active:scale-95">
      <span className="text-2xl">{icon}</span>
      <span className="text-xs text-gray-600 font-medium">{label}</span>
    </button>
  );
}

// 统计方块
function StatTile({ icon, label, value, color, bg }) {
  return (
    <div className={`${bg} rounded-xl p-4 flex items-center gap-3`}>
      <span className="text-2xl">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-gray-500">{label}</p>
        <p className={`text-base font-bold ${color} truncate`}>{value}</p>
      </div>
    </div>
  );
}
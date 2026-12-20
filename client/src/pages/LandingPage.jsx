import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Logo from '../components/Logo';
import Icon from '../components/Icon';

const FEATURES = [
  {
    icon: 'timer',
    title: '独立的个人计时器',
    desc: '番茄钟、正计时、倒计时三种模式。每个人有自己的节奏，不需要和别人同步开始或结束。',
  },
  {
    icon: 'users',
    title: '安静的同屋陪伴',
    desc: '最多 8 人的小房间，看见彼此正在专注，也可以聊两句。觉得吵时，一键进入勿扰模式。',
  },
  {
    icon: 'barChart',
    title: '专注被好好记录',
    desc: '周报、月历打卡、连续天数与个人目标，把「今天学了多久」变成可以回看的轨迹。',
  },
  {
    icon: 'headphones',
    title: '白噪音与专注视图',
    desc: '雨声、森林、咖啡馆三种环境音，配合全屏专注视图和结束提示音，把注意力收回来。',
  },
];

const DETAILS = [
  { icon: 'shieldCheck', label: '密码房与私密房间' },
  { icon: 'database', label: 'SQLite 本地存储与备份' },
  { icon: 'monitor', label: '桌面 / 移动端自适应' },
  { icon: 'zap', label: 'Socket.IO 实时同步' },
];

function HeroPreview() {
  const seats = [
    { name: '小满', status: 'focusing' },
    { name: '阿澈', status: 'focusing' },
    { name: '夏至', status: 'resting' },
    { name: '青禾', status: 'focusing' },
  ];
  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      {/* 主窗口 */}
      <div className="surface relative z-10 overflow-hidden rounded-3xl p-0 shadow-lift">
        <div className="flex items-center gap-2 border-b border-ink-200/60 bg-cream/80 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-brand-300" />
          <span className="ml-3 flex-1 truncate rounded-lg bg-white/80 px-3 py-1 text-[10px] text-ink-400">
            localhost:3001/room/1
          </span>
        </div>

        <div className="grid gap-3 bg-paper/80 p-4 sm:grid-cols-[1.15fr_0.85fr]">
          {/* 计时器主卡片 */}
          <div className="rounded-2xl border border-ink-200/60 bg-white p-4 shadow-soft">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-ink-500">我的计时器</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> 专注中
              </span>
            </div>
            <div className="relative mx-auto mt-4 flex h-36 w-36 items-center justify-center">
              <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
                <circle cx="60" cy="60" r="50" fill="none" stroke="#EFECE4" strokeWidth="7" />
                <circle
                  cx="60" cy="60" r="50" fill="none" stroke="#D98B2B" strokeWidth="7"
                  strokeLinecap="round" strokeDasharray="314" strokeDashoffset="88"
                />
              </svg>
              <div className="text-center">
                <div className="font-mono text-[30px] font-semibold leading-none tracking-tight text-ink-900">25:00</div>
                <div className="mt-1.5 text-[10px] text-ink-400">番茄钟 · 专注</div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-center gap-2">
              <span className="inline-flex h-8 items-center gap-1 rounded-xl bg-brand-700 px-3 text-[11px] font-medium text-cream">
                <Icon name="pause" className="h-3 w-3" /> 暂停
              </span>
              <span className="inline-flex h-8 items-center gap-1 rounded-xl border border-ink-200 bg-white px-3 text-[11px] font-medium text-ink-500">
                <Icon name="square" className="h-3 w-3" /> 结束
              </span>
            </div>
          </div>

          {/* 右侧成员与聊天 */}
          <div className="space-y-3">
            <div className="rounded-2xl border border-ink-200/60 bg-white p-3.5 shadow-soft">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-ink-500">同屋的人</span>
                <span className="text-[10px] text-ink-400">4 / 8</span>
              </div>
              <div className="space-y-2.5">
                {seats.map((s) => (
                  <div key={s.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ${s.name === '小满' ? 'bg-amber-600' : 'bg-brand-600'}`}>
                        {s.name[0]}
                      </span>
                      <span className="text-[11px] font-medium text-ink-700">{s.name}</span>
                    </div>
                    <span className={`h-1.5 w-1.5 rounded-full ${s.status === 'focusing' ? 'bg-brand-500' : 'bg-amber-400'}`} />
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-ink-200/60 bg-white p-3.5 shadow-soft">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-ink-500">
                <Icon name="message" className="h-3 w-3" /> 随便聊聊
              </div>
              <div className="space-y-2">
                <div className="max-w-[90%] rounded-xl rounded-tl-sm bg-ink-100 px-2.5 py-1.5 text-[10px] leading-relaxed text-ink-600">
                  今天目标：两套 408 真题
                </div>
                <div className="ml-auto max-w-[90%] rounded-xl rounded-tr-sm bg-brand-700 px-2.5 py-1.5 text-[10px] leading-relaxed text-cream">
                  一起冲，晚上见
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 浮动卡片：周报 */}
      <div className="absolute -bottom-6 -left-5 z-20 hidden animate-fade-in rounded-2xl border border-ink-200/70 bg-cream/95 p-3.5 shadow-lift backdrop-blur sm:block">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-cream">
            <Icon name="flame" className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] text-ink-400">本周专注</p>
            <p className="text-sm font-bold tracking-tight text-ink-900">6h 20m</p>
          </div>
        </div>
        <div className="mt-2.5 flex items-end gap-1">
          {[35, 55, 42, 78, 64, 90, 48].map((h, i) => (
            <span key={i} className={`w-2.5 rounded-full ${i === 5 ? 'bg-amber-500' : 'bg-brand-200'}`} style={{ height: `${h * 0.26}px` }} />
          ))}
        </div>
      </div>

      {/* 浮动卡片：白噪音 */}
      <div className="absolute -right-5 -top-6 z-20 hidden animate-fade-in items-center gap-2 rounded-2xl border border-ink-200/70 bg-cream/95 px-3.5 py-2.5 shadow-lift backdrop-blur sm:flex">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <Icon name="cloudRain" className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[10px] text-ink-400">正在播放</p>
          <p className="text-xs font-semibold text-ink-800">窗外小雨</p>
        </div>
        <span className="ml-1 flex items-end gap-0.5">
          {[6, 11, 8, 14].map((h, i) => (
            <span key={i} className="w-0.5 animate-pulse rounded-full bg-brand-500" style={{ height: `${h}px`, animationDelay: `${i * 150}ms` }} />
          ))}
        </span>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { user } = useAuth();
  const primaryTo = user ? '/home' : '/register';
  const primaryLabel = user ? '回到我的自习室' : '免费开始使用';

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-40 border-b border-ink-200/50 bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="rounded-xl" aria-label="虚拟自习室首页">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-ink-500 md:flex">
            <a href="#features" className="transition hover:text-ink-900">功能</a>
            <a href="#manifesto" className="transition hover:text-ink-900">设计理念</a>
            <a href="#run" className="transition hover:text-ink-900">本地运行</a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to="/home"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 text-sm font-medium text-cream transition hover:bg-brand-800"
              >
                进入自习室 <Icon name="arrowRight" className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="rounded-xl px-3 py-2 text-sm font-medium text-ink-600 transition hover:bg-ink-100/70 hover:text-ink-900">
                  登录
                </Link>
                <Link
                  to="/register"
                  className="inline-flex h-9 items-center rounded-xl bg-brand-700 px-3.5 text-sm font-medium text-cream shadow-sm transition hover:bg-brand-800"
                >
                  开始使用
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:pb-28 lg:pt-24">
          <div className="animate-slide-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200/80 bg-white/70 px-3 py-1.5 text-xs font-medium text-brand-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              陪伴式专注空间 · 不是线上教室
            </span>
            <h1 className="mt-6 text-[38px] font-bold leading-[1.18] tracking-[-0.03em] text-ink-900 sm:text-[52px]">
              把书桌，搬进一间
              <br />
              <span className="relative inline-block text-brand-700">
                安静的自习室
                <svg viewBox="0 0 220 12" className="absolute -bottom-2 left-0 w-full text-amber-400" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M3 8c50-6 130-8 214-3" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            <p className="mt-7 max-w-lg text-[16px] leading-relaxed text-ink-500 sm:text-[17px]">
              每个人有自己的计时器和学习节奏，只是恰好坐在同一间屋子里。
              打开番茄钟，放一点白噪音，知道此刻也有人和你一起安静地努力。
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={primaryTo}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-700 px-5 text-[15px] font-semibold text-cream shadow-sm transition hover:bg-brand-800 active:scale-[0.98]"
              >
                {primaryLabel}
                <Icon name="arrowRight" className="h-4 w-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-ink-200 bg-white/70 px-5 text-[15px] font-medium text-ink-700 transition hover:bg-white"
              >
                看看里面有什么
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-400">
              <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand-600" />独立计时，互不打扰</span>
              <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand-600" />本地运行，数据自持</span>
              <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand-600" />手机和电脑都能用</span>
            </div>
          </div>

          <div className="animate-fade-in lg:pl-2">
            <HeroPreview />
          </div>
        </div>
      </section>

      {/* 设计理念 */}
      <section id="manifesto" className="border-y border-ink-200/60 bg-cream/60">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="mb-10 max-w-xl">
            <p className="eyebrow">Why this room</p>
            <h2 className="mt-2 text-[28px] font-bold tracking-tight text-ink-900 sm:text-[32px]">
              不是统一上课，是各自努力、彼此陪伴
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-500">
              传统自习室容易变成「所有人一起开始、一起休息」的教室。这里更接近图书馆的一角：安静、有同伴，但时间属于你自己。
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { no: '01', icon: 'timer', title: '自己的节奏', desc: '番茄钟、正计时、倒计时自由切换，随时暂停或提前结束，不需要等别人。' },
              { no: '02', icon: 'bellOff', title: '可以看，也可以不打扰', desc: '聊天消息随时可看；开启勿扰后收起消息提示，只保留安静的陪伴感。' },
              { no: '03', icon: 'barChart', title: '沉淀成自己的记录', desc: '每一次专注都会进入周报和月历，让坚持有据可查，而不是凭感觉。' },
            ].map((item) => (
              <div key={item.no} className="group rounded-2xl border border-ink-200/60 bg-white/70 p-6 transition hover:-translate-y-0.5 hover:bg-white hover:shadow-soft">
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon name={item.icon} className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs text-ink-300">{item.no}</span>
                </div>
                <h3 className="mt-5 text-[17px] font-semibold text-ink-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 功能 */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow">Features</p>
            <h2 className="mt-2 text-[28px] font-bold tracking-tight text-ink-900 sm:text-[32px]">
              功能不堆砌，只留下真正用得上的
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-ink-400">
            从前端到服务端完整独立实现，适合作为一个「可以真正运行起来」的全栈作品。
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="surface flex gap-4 p-6 transition hover:border-brand-200 hover:shadow-lift">
              <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-cream shadow-sm">
                <Icon name={f.icon} className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-[16px] font-semibold text-ink-900">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-ink-200/60 bg-cream/70 px-5 py-4">
          {DETAILS.map((d) => (
            <span key={d.label} className="inline-flex items-center gap-2 text-xs font-medium text-ink-500">
              <Icon name={d.icon} className="h-4 w-4 text-brand-600" />
              {d.label}
            </span>
          ))}
        </div>
      </section>

      {/* 本地运行 */}
      <section id="run" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:pb-28">
        <div className="overflow-hidden rounded-3xl bg-brand-900 text-cream shadow-lift">
          <div className="grid gap-10 p-7 sm:p-10 lg:grid-cols-[0.9fr_1.1fr] lg:p-14">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300/90">Run locally</p>
              <h2 className="mt-3 text-[28px] font-bold leading-tight tracking-tight sm:text-[32px]">
                在自己的电脑上，
                <br />
                两分钟跑起来
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-cream/65">
                不需要买服务器，也不需要长期挂着公网。前端已经构建好，服务端和 SQLite 数据都在本地，想展示时双击启动即可。
              </p>
              <div className="mt-6 inline-flex items-center gap-2 rounded-xl border border-cream/15 bg-cream/5 px-3.5 py-2.5 text-xs text-cream/70">
                <Icon name="info" className="h-4 w-4 text-amber-300" />
                演示数据使用独立数据库，不会污染你的真实记录
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-medium text-cream/50">方式一：直接启动</p>
                <pre className="code-block overflow-x-auto border-cream/10 bg-ink-900/70"><code>{`start.bat
# 浏览器打开 http://localhost:3001`}</code></pre>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-cream/50">方式二：用演示数据体验</p>
                <pre className="code-block overflow-x-auto border-cream/10 bg-ink-900/70"><code>{`npm run seed:demo
npm run demo
# 演示账号：小满 / demo123456`}</code></pre>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 页脚 */}
      <footer className="border-t border-ink-200/60 bg-cream/50">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <Logo />
          <p className="text-xs text-ink-400">为安静努力的人做的一间小房间 · React + Express + Socket.IO + SQLite</p>
        </div>
      </footer>
    </div>
  );
}
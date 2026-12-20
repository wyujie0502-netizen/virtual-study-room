import { Link } from 'react-router-dom';
import Logo from './Logo';
import Icon from './Icon';

const POINTS = [
  { icon: 'timer', text: '独立计时器，每个人按自己的节奏专注' },
  { icon: 'users', text: '同屋陪伴与排行榜，安静但有学习氛围' },
  { icon: 'barChart', text: '周报、月历与专注记录，看得见的积累' },
];

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1.05fr_1fr]">
      {/* 品牌区 */}
      <aside className="relative hidden overflow-hidden bg-brand-900 p-10 text-cream lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute -right-28 -top-28 h-96 w-96 rounded-full border border-cream/10" />
        <div className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 rounded-full border border-cream/10" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.055]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)', backgroundSize: '22px 22px' }} />

        <div className="relative">
          <Link to="/" className="inline-flex rounded-xl">
            <Logo light markClass="w-10 h-10" />
          </Link>
        </div>

        <div className="relative max-w-md animate-fade-in">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.24em] text-cream/50">
            Quiet company, deep focus
          </p>
          <h2 className="text-[34px] font-bold leading-[1.25] tracking-tight xl:text-[40px]">
            一个人的专注，
            <br />
            也可以有人同行。
          </h2>
          <p className="mt-5 text-[15px] leading-relaxed text-cream/65">
            去掉喧闹的课堂感，只保留恰到好处的陪伴。打开计时器，和白噪音一起进入自己的节奏。
          </p>

          <ul className="mt-10 space-y-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-sm text-cream/80">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-cream/15 bg-cream/5 text-amber-300">
                  <Icon name={p.icon} className="h-4 w-4" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-cream/40">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          本地自托管 · 专注数据留在自己的电脑里
        </div>
      </aside>

      {/* 表单区 */}
      <main className="flex min-h-screen flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex rounded-xl lg:hidden">
            <Logo markClass="w-8 h-8" />
          </Link>
          <Link
            to="/"
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-ink-400 transition hover:text-ink-700"
          >
            <Icon name="arrowLeft" className="h-4 w-4" />
            返回首页
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <div className="mb-8 animate-slide-up">
            <h1 className="text-[28px] font-bold tracking-tight text-ink-900">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-ink-500">{subtitle}</p>}
          </div>
          <div className="animate-slide-up">{children}</div>
        </div>

        <p className="text-center text-xs text-ink-300">虚拟自习室 · 为自己的节奏留一张安静的书桌</p>
      </main>
    </div>
  );
}
import { cx } from './Icon';

export function LogoMark({ className = 'w-9 h-9' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#1F5C4D" />
      <rect x="1" y="1" width="38" height="38" rx="11" fill="none" stroke="rgba(251,249,244,0.14)" />
      <path d="M10.5 13.2c3.3 0 6 1 7.8 2.8v12.4c-1.8-1.6-4.5-2.5-7.8-2.5V13.2Z" fill="#FBF7EE" />
      <path d="M29.5 13.2c-3.3 0-6 1-7.8 2.8v12.4c1.8-1.6 4.5-2.5 7.8-2.5V13.2Z" fill="#E7DCC6" />
      <path d="M20 16v12.4" stroke="#1F5C4D" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="20" cy="9.9" r="2.4" fill="#E6A23C" />
    </svg>
  );
}

export default function Logo({ className = '', markClass = 'w-9 h-9', light = false, compact = false }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5 select-none', className)}>
      <LogoMark className={markClass} />
      {!compact && (
        <span className="leading-none">
          <span className={cx('block text-[17px] font-bold tracking-tight', light ? 'text-cream' : 'text-ink-900')}>
            虚拟自习室
          </span>
          <span className={cx('mt-1 block text-[9px] font-semibold uppercase tracking-[0.22em]', light ? 'text-cream/55' : 'text-ink-400')}>
            Study Room
          </span>
        </span>
      )}
    </span>
  );
}
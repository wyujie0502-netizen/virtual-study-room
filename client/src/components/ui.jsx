import { useEffect, useRef, useState } from 'react';
import Icon, { cx } from './Icon';

const AVATAR_COLORS = [
  'bg-brand-600', 'bg-amber-600', 'bg-rose-600', 'bg-sky-700',
  'bg-violet-600', 'bg-teal-600', 'bg-orange-600', 'bg-emerald-700',
];

export function avatarColor(nickname = '') {
  let hash = 0;
  for (let i = 0; i < nickname.length; i++) {
    hash = nickname.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function Avatar({ nickname = '?', size = 'md', className = '' }) {
  const sizes = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-16 h-16 text-xl',
  };
  const initial = (nickname || '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      className={cx(
        'inline-flex flex-shrink-0 items-center justify-center rounded-full font-semibold text-white shadow-sm ring-2 ring-white/70',
        sizes[size] || sizes.md,
        avatarColor(nickname),
        className
      )}
    >
      {initial}
    </span>
  );
}

export function Button({
  children, variant = 'primary', size = 'md', className = '', type = 'button', loading = false, disabled, ...props
}) {
  const variants = {
    primary: 'bg-brand-700 text-cream hover:bg-brand-800 shadow-sm border border-brand-700/10',
    amber: 'bg-amber-500 text-white hover:bg-amber-600 shadow-sm border border-amber-600/10',
    secondary: 'bg-white text-ink-700 border border-ink-200 hover:bg-ink-50',
    ghost: 'text-ink-600 hover:bg-ink-100/80 border border-transparent',
    soft: 'bg-brand-50 text-brand-800 border border-brand-100 hover:bg-brand-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm',
    'danger-soft': 'bg-rose-50 text-rose-600 border border-rose-100 hover:bg-rose-100',
  };
  const sizes = {
    xs: 'h-8 px-2.5 text-xs rounded-lg gap-1 sm:h-7',
    sm: 'h-10 px-3 text-sm rounded-xl gap-1.5 sm:h-9',
    md: 'h-11 px-4 text-sm rounded-xl gap-2 sm:h-10',
    lg: 'h-12 px-5 text-[15px] rounded-xl gap-2',
    icon: 'h-10 w-10 rounded-xl justify-center sm:h-9 sm:w-9',
    'icon-sm': 'h-9 w-9 rounded-lg justify-center sm:h-8 sm:w-8',
  };
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        className
      )}
      {...props}
    >
      {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, variant = 'ghost', size = 'icon', className = '', children, ...props }) {
  return (
    <Button variant={variant} size={size} className={className} title={label} aria-label={label} {...props}>
      {icon ? <Icon name={icon} className={size === 'icon-sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]'} /> : children}
    </Button>
  );
}

export function Badge({ children, tone = 'neutral', className = '' }) {
  const tones = {
    neutral: 'bg-ink-100 text-ink-600 border-ink-200',
    green: 'bg-brand-50 text-brand-700 border-brand-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    blue: 'bg-sky-50 text-sky-700 border-sky-200',
    purple: 'bg-violet-50 text-violet-700 border-violet-200',
  };
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium', tones[tone] || tones.neutral, className)}>
      {children}
    </span>
  );
}

export function RoomTypeBadge({ room, className = '' }) {
  if (room.has_password) {
    return <Badge tone="amber" className={className}><Icon name="key" className="w-3 h-3" />密码房</Badge>;
  }
  if (room.is_private) {
    return <Badge tone="purple" className={className}><Icon name="lock" className="w-3 h-3" />私密</Badge>;
  }
  return <Badge tone="green" className={className}><Icon name="globe" className="w-3 h-3" />公开</Badge>;
}

export function Card({ children, className = '', padded = true, ...props }) {
  return (
    <div className={cx('surface', padded && 'p-5', className)} {...props}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, subtitle, right, icon, className = '' }) {
  return (
    <div className={cx('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="flex items-start gap-2.5">
        {icon && (
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Icon name={icon} className="w-4 h-4" />
          </span>
        )}
        <div>
          <h3 className="text-[15px] font-semibold tracking-tight text-ink-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-ink-400">{subtitle}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function Input({
  label, error, hint, icon, rightSlot, className = '', inputClassName = '', id, ...props
}) {
  return (
    <label className={cx('block', className)} htmlFor={id}>
      {label && <span className="mb-1.5 block text-sm font-medium text-ink-700">{label}</span>}
      <span className="relative block">
        {icon && (
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400">
            <Icon name={icon} className="w-4 h-4" />
          </span>
        )}
        <input
          id={id}
          className={cx(
            'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-ink-800 placeholder:text-ink-300 transition',
            'focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10',
            error ? 'border-rose-300' : 'border-ink-200 hover:border-ink-300',
            icon && 'pl-10',
            rightSlot && 'pr-11',
            inputClassName
          )}
          {...props}
        />
        {rightSlot && (
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{rightSlot}</span>
        )}
      </span>
      {error ? (
        <span className="mt-1.5 block text-xs text-rose-600">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs text-ink-400">{hint}</span>
      ) : null}
    </label>
  );
}

export function Skeleton({ className = '' }) {
  return <div className={cx('skeleton rounded-xl', className)} />;
}

export function EmptyState({ icon = 'bookOpen', title, description, action, className = '' }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-ink-200 bg-cream text-ink-400">
        <Icon name={icon} className="w-6 h-6" />
      </div>
      <p className="text-[15px] font-semibold text-ink-800">{title}</p>
      {description && <p className="mt-1 max-w-xs text-sm text-ink-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Modal({
  open, onClose, title, description, children, footer, maxWidth = 'max-w-md', className = '',
}) {
  const overlayRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/40 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
      onMouseDown={(e) => { if (e.target === overlayRef.current) onClose?.(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-ink-200/70 bg-cream px-5 pt-5 shadow-lift animate-slide-up',
          'pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:animate-scale-in sm:rounded-2xl sm:p-6',
          maxWidth,
          className
        )}
      >
        {(title || onClose) && (
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              {title && <h3 className="text-lg font-semibold tracking-tight text-ink-900">{title}</h3>}
              {description && <p className="mt-1 text-sm text-ink-500">{description}</p>}
            </div>
            {onClose && (
              <IconButton icon="x" label="关闭" size="icon-sm" onClick={onClose} className="-mr-1 -mt-1 flex-shrink-0" />
            )}
          </div>
        )}
        {children}
        {footer && <div className="modal-footer mt-6 flex justify-end gap-2.5">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open, title, description, confirmText = '确认', cancelText = '取消', tone = 'danger', loading = false, onConfirm, onCancel,
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onCancel}
      title={title}
      maxWidth="max-w-sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>{cancelText}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmText}
          </Button>
        </>
      }
    >
      {description && <p className="text-sm leading-relaxed text-ink-600">{description}</p>}
    </Modal>
  );
}

export function Toggle({ checked, onChange, label, description, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cx(
        'flex w-full items-center justify-between gap-4 rounded-xl border px-3.5 py-3 text-left transition',
        checked ? 'border-brand-200 bg-brand-50/70' : 'border-ink-200 bg-white hover:bg-ink-50/60',
        disabled && 'cursor-not-allowed opacity-50'
      )}
    >
      <span>
        <span className="block text-sm font-medium text-ink-800">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-ink-400">{description}</span>}
      </span>
      <span className={cx(
        'relative h-5 w-9 flex-shrink-0 rounded-full transition',
        checked ? 'bg-brand-600' : 'bg-ink-300'
      )}>
        <span className={cx(
          'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all',
          checked ? 'left-[18px]' : 'left-0.5'
        )} />
      </span>
    </button>
  );
}

export function useDebouncedState(initial, delay = 200) {
  const [value, setValue] = useState(initial);
  const [debounced, setDebounced] = useState(initial);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return [value, setValue, debounced];
}
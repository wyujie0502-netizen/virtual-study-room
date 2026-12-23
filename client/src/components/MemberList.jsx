import Icon, { cx } from './Icon';
import { Avatar, Badge } from './ui';

const STATUS_CONFIG = {
  focusing: { label: '专注中', dot: 'bg-amber-500', text: 'text-amber-700' },
  resting: { label: '休息中', dot: 'bg-brand-500', text: 'text-brand-700' },
  offline: { label: '离线', dot: 'bg-ink-300', text: 'text-ink-400' },
};

export default function MemberList({ members }) {
  const emptySeats = Math.max(0, 8 - members.length);

  return (
    <div className="surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-700">
          <Icon name="users" className="h-4 w-4 text-brand-700" />
          房间成员
        </h3>
        <Badge tone="neutral">{members.length} / 8</Badge>
      </div>

      {members.length === 0 ? (
        <p className="py-4 text-center text-xs text-ink-400">房间里暂时没有人</p>
      ) : (
        <div className="space-y-1">
          {members.map((m) => {
            const effectiveStatus = m.isOnline === false ? 'offline' : (m.status || 'offline');
            const status = STATUS_CONFIG[effectiveStatus] || STATUS_CONFIG.offline;
            const showActivity = effectiveStatus === 'focusing' && m.activityVisible !== false && m.activity;
            return (
              <div
                key={m.userId}
                className={cx(
                  'flex items-center gap-3 rounded-xl px-2 py-2 transition',
                  effectiveStatus === 'offline' ? 'opacity-55' : 'hover:bg-cream/70'
                )}
              >
                <div className="relative flex-shrink-0">
                  <Avatar nickname={m.nickname} size="sm" className="ring-0" />
                  <span className={cx('absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white', status.dot)} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-800">{m.nickname}</p>
                  <p className={cx('mt-0.5 truncate text-[11px]', status.text)} title={showActivity ? m.activity : undefined}>
                    {status.label}
                    {showActivity && <span className="text-ink-500"> · {m.activity}</span>}
                  </p>
                </div>
                {effectiveStatus === 'focusing' && (
                  <span className="flex items-end gap-0.5" aria-hidden="true">
                    <span className="h-1.5 w-0.5 animate-pulse rounded-full bg-amber-400" />
                    <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-amber-400" style={{ animationDelay: '150ms' }} />
                    <span className="h-2 w-0.5 animate-pulse rounded-full bg-amber-400" style={{ animationDelay: '300ms' }} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {emptySeats > 0 && (
        <div className="mt-4 border-t border-ink-100 pt-3.5">
          <div className="flex items-center justify-between text-[11px] text-ink-400">
            <span>空位 {emptySeats} 个</span>
            <span className="flex items-center gap-1">
              {Array.from({ length: 8 }).map((_, i) => (
                <span key={i} className={cx('h-1.5 w-1.5 rounded-full', i < members.length ? 'bg-brand-500' : 'bg-ink-200')} />
              ))}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
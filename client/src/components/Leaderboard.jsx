import Icon, { cx } from './Icon';
import { Avatar } from './ui';

const RANK_STYLES = {
  1: 'bg-amber-500 text-white',
  2: 'bg-ink-300 text-white',
  3: 'bg-orange-700/80 text-white',
};

export default function Leaderboard({ leaderboard }) {
  return (
    <div className="surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-700">
          <Icon name="trophy" className="h-4 w-4 text-amber-600" />
          房间排行榜
        </h3>
        <span className="text-[10px] text-ink-400">每 10 秒刷新</span>
      </div>

      {leaderboard.length === 0 ? (
        <p className="py-4 text-center text-xs text-ink-400">暂无专注记录</p>
      ) : (
        <div className="space-y-1">
          {leaderboard.map((entry) => (
            <div key={entry.userId} className="flex items-center gap-2.5 rounded-xl px-1.5 py-2 transition hover:bg-cream/70">
              <span
                className={cx(
                  'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums',
                  RANK_STYLES[entry.rank] || 'bg-cream text-ink-400'
                )}
              >
                {entry.rank}
              </span>
              <Avatar nickname={entry.nickname} size="xs" className="ring-0" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-700">
                {entry.nickname}
              </span>
              <span className="flex-shrink-0 font-mono text-xs font-semibold text-brand-700 tabular-nums">
                {entry.displayTime}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
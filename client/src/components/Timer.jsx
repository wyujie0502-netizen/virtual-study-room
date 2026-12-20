import { useEffect, useState } from 'react';
import Icon, { cx } from './Icon';
import { Badge, Button } from './ui';

// 格式化秒数为 MM:SS
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

const MODES = [
  { key: 'pomodoro', label: '番茄钟', desc: '专注 + 休息循环', icon: 'timer' },
  { key: 'stopwatch', label: '正计时', desc: '自由专注，随时停止', icon: 'play' },
  { key: 'countdown', label: '倒计时', desc: '设定目标时长', icon: 'clock' },
];

const MODE_LABELS = {
  pomodoro: '番茄钟',
  stopwatch: '正计时',
  countdown: '倒计时',
};

export default function Timer({ timerState, onStart, onStop, onCancel, onPause, onResume, large = false }) {
  const {
    mode = 'pomodoro',
    phase,
    pausedPhase,
    remaining,
    elapsed,
    totalDuration,
    focusDuration,
  } = timerState;

  // 当前选择的模式（仅在 idle 时可切换）
  const [selectedMode, setSelectedMode] = useState(mode || 'pomodoro');
  const [customFocus, setCustomFocus] = useState(25);
  const [customBreak, setCustomBreak] = useState(5);
  const [countdownMin, setCountdownMin] = useState(30);

  const isIdle = phase === 'idle';
  const isPaused = phase === 'paused';

  // 计时结束后，空闲态默认回到服务端记录的模式
  useEffect(() => {
    if (isIdle && mode) setSelectedMode(mode);
  }, [isIdle, mode]);

  // 暂停时用「暂停前的阶段」来决定显示的颜色 / 文案
  const effectivePhase = isPaused ? (pausedPhase || 'focusing') : phase;
  const isFocusing = effectivePhase === 'focusing';
  const isResting = effectivePhase === 'resting';

  // 根据模式计算显示的进度和时间
  let progress, displayTime, progressColor;
  if (isIdle && mode === 'pomodoro') {
    progress = 100;
    displayTime = formatTime((selectedMode === 'pomodoro' ? customFocus * 60 : (focusDuration || 25 * 60)));
    progressColor = '#C5BEB0';
  } else if (isIdle && mode === 'countdown') {
    progress = 100;
    displayTime = formatTime(selectedMode === 'countdown' ? countdownMin * 60 : (totalDuration || 30 * 60));
    progressColor = '#C5BEB0';
  } else if (isIdle) {
    progress = 0;
    displayTime = formatTime(0);
    progressColor = '#C5BEB0';
  } else if (mode === 'stopwatch') {
    // 正计时：从 0 往上，无固定上限，环做旋转动画
    progress = 0;
    displayTime = formatTime(elapsed || 0);
    progressColor = isPaused ? '#9E9789' : '#3F8F73';
  } else {
    // 倒计时/番茄钟进行中
    progress = totalDuration > 0 ? (remaining / totalDuration) * 100 : 100;
    displayTime = formatTime(remaining || 0);
    progressColor = isPaused ? '#9E9789' : isFocusing ? '#D98B2B' : '#3F8F73';
  }

  const phaseLabel = isIdle
    ? '等待开始'
    : isPaused
    ? `已暂停${pausedPhase === 'resting' ? '（休息）' : pausedPhase === 'focusing' ? '（专注）' : ''}`
    : isFocusing
    ? '专注中'
    : '休息中';

  const phaseTone = isPaused
    ? 'bg-ink-100 text-ink-500 border-ink-200'
    : isFocusing
    ? 'bg-amber-50 text-amber-800 border-amber-200'
    : isResting
    ? 'bg-brand-50 text-brand-700 border-brand-200'
    : 'bg-cream text-ink-400 border-ink-200';

  const handleStart = () => {
    if (selectedMode === 'pomodoro') {
      onStart({ mode: 'pomodoro', focusDuration: customFocus, breakDuration: customBreak });
    } else if (selectedMode === 'stopwatch') {
      onStart({ mode: 'stopwatch' });
    } else {
      onStart({ mode: 'countdown', duration: countdownMin * 60 });
    }
  };

  const isRunning = !isIdle;
  // 正计时在「专注中」时按钮是「结束计时」，其余进行中状态的按钮是「取消计时」
  const showEndStopwatch = mode === 'stopwatch' && effectivePhase === 'focusing';

  const ringSize = large ? 'w-64 h-64' : 'w-44 h-44';
  const timeTextSize = large ? 'text-6xl' : 'text-[34px]';
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className={cx('surface', large ? 'p-8' : 'p-5')}>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-700">
            <Icon name="timer" className="h-4 w-4 text-brand-700" />
            我的计时器
          </h3>
          <p className="mt-0.5 text-[11px] text-ink-400">每个人独立计时，互不影响</p>
        </div>
        <Badge tone="neutral" className="flex-shrink-0">独立计时</Badge>
      </div>

      {/* 模式选择器 - 仅在 idle 时可切换 */}
      {isIdle && (
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-cream p-1">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setSelectedMode(m.key)}
              className={cx(
                'flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[11px] font-medium transition sm:text-xs',
                selectedMode === m.key
                  ? 'bg-white text-brand-800 shadow-sm'
                  : 'text-ink-400 hover:text-ink-600'
              )}
              title={m.desc}
            >
              <Icon name={m.icon} className="h-3.5 w-3.5" />
              {m.label}
            </button>
          ))}
        </div>
      )}

      {/* 进行中的模式标签 */}
      {isRunning && (
        <div className="mb-4 flex justify-center">
          <Badge tone={mode === 'stopwatch' ? 'green' : mode === 'countdown' ? 'blue' : 'amber'}>
            <Icon name={MODES.find((m) => m.key === mode)?.icon || 'timer'} className="h-3 w-3" />
            {MODE_LABELS[mode] || '计时中'}
          </Badge>
        </div>
      )}

      {/* 进度环 */}
      <div className={cx('relative mx-auto', ringSize)}>
        <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={radius} fill="none" stroke="#EFECE4" strokeWidth={large ? 6 : 7} />
          {/* 正计时模式：动画填充环（暂停时不动） */}
          {mode === 'stopwatch' && isFocusing && !isPaused ? (
            <circle
              cx="50" cy="50" r={radius} fill="none" stroke={progressColor}
              strokeWidth={large ? 6 : 7} strokeLinecap="round" opacity="0.32"
              strokeDasharray={`${circumference / 4} ${circumference}`}
            >
              <animateTransform
                attributeName="transform" type="rotate"
                from="0 50 50" to="360 50 50" dur="8s" repeatCount="indefinite"
              />
            </circle>
          ) : (
            <circle
              cx="50" cy="50" r={radius} fill="none" stroke={progressColor}
              strokeWidth={large ? 6 : 7} strokeLinecap="round"
              strokeDasharray={`${circumference}`}
              strokeDashoffset={`${circumference * (1 - Math.min(Math.max(progress, 0), 100) / 100)}`}
              className="transition-all duration-1000"
            />
          )}
        </svg>
        {/* 中间文字 */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={cx(
              'font-mono font-semibold leading-none tracking-tight tabular-nums',
              timeTextSize,
              isPaused ? 'text-ink-500' : isFocusing ? 'text-amber-700' : isResting ? 'text-brand-700' : 'text-ink-300'
            )}
          >
            {displayTime}
          </span>
          <span
            className={cx(
              'mt-2 font-medium',
              large ? 'text-sm' : 'text-xs',
              isPaused ? 'text-ink-400' : isFocusing ? 'text-amber-600' : isResting ? 'text-brand-600' : 'text-ink-400'
            )}
          >
            {isIdle ? '就绪' : isPaused ? '已暂停' : isFocusing ? '专注' : '休息'}
          </span>
        </div>
      </div>

      {/* 阶段标签 */}
      <div className="mt-4 flex justify-center">
        <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium', phaseTone)}>
          <span className={cx(
            'h-1.5 w-1.5 rounded-full',
            isPaused ? 'bg-ink-400' : isFocusing ? 'bg-amber-500' : isResting ? 'bg-brand-500' : 'bg-ink-300'
          )} />
          {phaseLabel}
        </span>
      </div>

      {/* 参数设置 - 仅在 idle 时显示 */}
      {isIdle && selectedMode === 'pomodoro' && (
        <div className="mt-4 flex items-stretch gap-2">
          <div className="flex-1 rounded-xl border border-ink-200/70 bg-cream/60 px-2 py-2 text-center">
            <span className="block text-[11px] text-ink-400">专注时长</span>
            <div className="mt-1 flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setCustomFocus(Math.max(5, customFocus - 5))}
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-ink-500 shadow-sm transition hover:bg-ink-100"
                aria-label="减少专注时长"
              >
                <Icon name="minus" className="h-3 w-3" />
              </button>
              <span className="w-10 font-mono text-sm font-semibold text-ink-800">{customFocus}<span className="ml-0.5 text-[10px] font-normal text-ink-400">分</span></span>
              <button
                type="button"
                onClick={() => setCustomFocus(Math.min(60, customFocus + 5))}
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-ink-500 shadow-sm transition hover:bg-ink-100"
                aria-label="增加专注时长"
              >
                <Icon name="plus" className="h-3 w-3" />
              </button>
            </div>
          </div>
          <div className="flex-1 rounded-xl border border-ink-200/70 bg-cream/60 px-2 py-2 text-center">
            <span className="block text-[11px] text-ink-400">休息时长</span>
            <div className="mt-1 flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setCustomBreak(Math.max(1, customBreak - 1))}
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-ink-500 shadow-sm transition hover:bg-ink-100"
                aria-label="减少休息时长"
              >
                <Icon name="minus" className="h-3 w-3" />
              </button>
              <span className="w-10 font-mono text-sm font-semibold text-ink-800">{customBreak}<span className="ml-0.5 text-[10px] font-normal text-ink-400">分</span></span>
              <button
                type="button"
                onClick={() => setCustomBreak(Math.min(30, customBreak + 1))}
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-ink-500 shadow-sm transition hover:bg-ink-100"
                aria-label="增加休息时长"
              >
                <Icon name="plus" className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      {isIdle && selectedMode === 'countdown' && (
        <div className="mt-4 flex items-center justify-center gap-2.5 rounded-xl border border-ink-200/70 bg-cream/60 px-3 py-2.5 text-xs text-ink-500">
          <span>目标时长</span>
          <button
            type="button"
            onClick={() => setCountdownMin(Math.max(1, countdownMin - 5))}
            className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-ink-500 shadow-sm transition hover:bg-ink-100"
            aria-label="减少倒计时时长"
          >
            <Icon name="minus" className="h-3 w-3" />
          </button>
          <span className="w-10 text-center font-mono text-base font-semibold text-ink-800">{countdownMin}</span>
          <button
            type="button"
            onClick={() => setCountdownMin(Math.min(120, countdownMin + 5))}
            className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-ink-500 shadow-sm transition hover:bg-ink-100"
            aria-label="增加倒计时时长"
          >
            <Icon name="plus" className="h-3 w-3" />
          </button>
          <span>分钟</span>
        </div>
      )}

      {isIdle && selectedMode === 'stopwatch' && (
        <p className="mt-4 rounded-xl bg-cream/60 px-3 py-2.5 text-center text-xs text-ink-400">
          正计时没有时间限制，准备就绪后开始专注
        </p>
      )}

      {/* 按钮区 */}
      <div className={cx('mt-4', large && 'mx-auto max-w-sm')}>
        {/* 空闲 → 开始 */}
        {isIdle && (
          <Button
            onClick={handleStart}
            variant={selectedMode === 'stopwatch' ? 'primary' : 'amber'}
            size="lg"
            className="w-full"
          >
            <Icon name="play" className="h-4 w-4" />
            {selectedMode === 'stopwatch' ? '开始专注' : selectedMode === 'countdown' ? '开始倒计时' : '开始番茄钟'}
          </Button>
        )}

        {/* 进行中 → 暂停 + 结束/取消 */}
        {isRunning && !isPaused && (
          <div className="flex gap-2">
            <Button onClick={onPause} variant="primary" className="flex-1">
              <Icon name="pause" className="h-4 w-4" />
              暂停
            </Button>
            {showEndStopwatch ? (
              <Button onClick={onStop} variant="soft" className="flex-1">
                <Icon name="square" className="h-3.5 w-3.5" />
                结束并保存
              </Button>
            ) : (
              <Button onClick={onCancel} variant="danger-soft" className="flex-1">
                取消计时
              </Button>
            )}
          </div>
        )}

        {/* 已暂停 → 继续 + 结束/取消 */}
        {isRunning && isPaused && (
          <div className="flex gap-2">
            <Button onClick={onResume} variant="amber" className="flex-1">
              <Icon name="play" className="h-4 w-4" />
              继续
            </Button>
            {showEndStopwatch ? (
              <Button onClick={onStop} variant="danger-soft" className="flex-1">
                <Icon name="square" className="h-3.5 w-3.5" />
                结束并保存
              </Button>
            ) : (
              <Button onClick={onCancel} variant="danger-soft" className="flex-1">
                取消计时
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
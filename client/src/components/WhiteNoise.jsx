import { useState, useEffect } from 'react';
import { whiteNoisePlayer, SOUND_CONFIG } from '../utils/sounds';
import Icon, { cx } from './Icon';

const SOUND_TYPES = Object.entries(SOUND_CONFIG).map(([key, cfg]) => ({ key, ...cfg }));
const SOUND_ICONS = { rain: 'cloudRain', forest: 'leaf', cafe: 'coffee' };

export default function WhiteNoise() {
  const [isOpen, setIsOpen] = useState(false);
  const [playing, setPlaying] = useState(null);
  const [volume, setVolume] = useState(0.5);

  useEffect(() => {
    return () => { whiteNoisePlayer.stop(); };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setIsOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const handleToggle = (type) => {
    if (playing === type) {
      whiteNoisePlayer.stop();
      setPlaying(null);
    } else {
      whiteNoisePlayer.play(type);
      setPlaying(type);
    }
  };

  const handleVolumeChange = (e) => {
    const vol = parseFloat(e.target.value);
    setVolume(vol);
    whiteNoisePlayer.setVolume(vol);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className={cx(
          'inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition sm:px-3',
          playing
            ? 'border-brand-200 bg-brand-50 text-brand-800'
            : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
        )}
        title="环境音效"
      >
        <Icon name={playing ? SOUND_ICONS[playing] : 'headphones'} className="h-4 w-4" />
        <span className="hidden sm:inline">
          {playing ? SOUND_CONFIG[playing]?.name : '白噪音'}
        </span>
        {playing && (
          <span className="ml-0.5 flex h-3 items-end gap-0.5" aria-hidden="true">
            <span className="h-1.5 w-0.5 animate-pulse rounded-full bg-brand-500" />
            <span className="h-3 w-0.5 animate-pulse rounded-full bg-brand-500" style={{ animationDelay: '150ms' }} />
            <span className="h-2 w-0.5 animate-pulse rounded-full bg-brand-500" style={{ animationDelay: '300ms' }} />
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-2 w-[300px] origin-top-right animate-scale-in rounded-2xl border border-ink-200/70 bg-cream p-4 shadow-lift">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
                  <Icon name="headphones" className="h-4 w-4 text-brand-700" />
                  环境音效
                </h4>
                <p className="mt-0.5 text-[11px] text-ink-400">选一种背景音，陪自己安静一会儿</p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-100 hover:text-ink-600"
                aria-label="关闭音效面板"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {SOUND_TYPES.map((sound) => (
                <button
                  key={sound.key}
                  type="button"
                  onClick={() => handleToggle(sound.key)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                    playing === sound.key
                      ? 'border-brand-200 bg-white shadow-soft'
                      : 'border-transparent bg-white/50 hover:bg-white'
                  )}
                >
                  <span className={cx(
                    'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl',
                    playing === sound.key ? 'bg-brand-700 text-cream' : 'bg-cream text-ink-500'
                  )}>
                    <Icon name={SOUND_ICONS[sound.key] || 'headphones'} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-sm font-medium text-ink-800">{sound.name}</div>
                    <div className="mt-0.5 truncate text-[11px] text-ink-400">{sound.desc}</div>
                  </div>
                  {playing === sound.key && (
                    <div className="flex flex-shrink-0 items-end gap-0.5" aria-hidden="true">
                      <span className="h-2 w-0.5 animate-pulse rounded-full bg-brand-500" />
                      <span className="h-4 w-0.5 animate-pulse rounded-full bg-brand-500" style={{ animationDelay: '150ms' }} />
                      <span className="h-3 w-0.5 animate-pulse rounded-full bg-brand-500" style={{ animationDelay: '300ms' }} />
                    </div>
                  )}
                </button>
              ))}
            </div>

            {playing && (
              <div className="mt-4 border-t border-ink-100 pt-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs text-ink-500">
                    <Icon name="volume" className="h-3.5 w-3.5" /> 音量
                  </span>
                  <span className="font-mono text-xs text-ink-500">{Math.round(volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={volume}
                  onChange={handleVolumeChange}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink-200 accent-[#2f725d]"
                  aria-label="白噪音音量"
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
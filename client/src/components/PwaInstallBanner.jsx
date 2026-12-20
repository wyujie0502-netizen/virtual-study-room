import { useState, useEffect, useCallback } from 'react';
import { LogoMark } from './Logo';
import Icon from './Icon';
import { Button } from './ui';

export default function PwaInstallBanner() {
  const [show, setShow] = useState(false);

  const handleInstalled = useCallback(() => setShow(false), []);

  const check = useCallback(() => {
    // 用户主动关闭过就不再打扰
    try {
      if (localStorage.getItem('vsr_pwa_dismissed') === '1') return;
    } catch (e) { /* 忽略隐私模式下的存储异常 */ }
    // 直接读全局变量，不做状态中转
    if (window.__pwaInstallPrompt && !window.__pwaInstalled) {
      setShow(true);
    }
  }, []);

  const handleDismiss = useCallback(() => {
    try {
      localStorage.setItem('vsr_pwa_dismissed', '1');
    } catch (e) { /* 忽略 */ }
    setShow(false);
  }, []);

  useEffect(() => {
    // 立即检查（pwa-install.js 可能已经捕获了事件）
    check();

    // 持续监听
    window.addEventListener('pwa:installable', check);
    window.addEventListener('pwa:installed', handleInstalled);

    // 兜底：每秒轮询一次，持续 60 秒（确保不遗漏）
    let ticks = 0;
    const timer = setInterval(() => {
      try {
        if (localStorage.getItem('vsr_pwa_dismissed') === '1') {
          clearInterval(timer);
          return;
        }
      } catch (e) { /* 忽略 */ }
      if (window.__pwaInstallPrompt && !window.__pwaInstalled) {
        setShow(true);
        clearInterval(timer);
      }
      if (++ticks > 60) clearInterval(timer);
    }, 1000);

    return () => {
      window.removeEventListener('pwa:installable', check);
      window.removeEventListener('pwa:installed', handleInstalled);
      clearInterval(timer);
    };
  }, [check, handleInstalled]);

  const handleInstall = async () => {
    const prompt = window.__pwaInstallPrompt;
    if (!prompt) return;
    await prompt.prompt();
    window.__pwaInstallPrompt = null;
    window.__pwaInstalled = true;
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[calc(100%-2rem)] max-w-sm animate-slide-up">
      <div className="flex items-center gap-3.5 rounded-2xl border border-ink-200/70 bg-cream/95 p-3.5 pr-3.5 shadow-lift backdrop-blur">
        <LogoMark className="h-10 w-10 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink-900">把自习室装到桌面</p>
          <p className="mt-0.5 text-xs text-ink-400">像普通软件一样打开，专注更方便</p>
        </div>
        <Button size="sm" onClick={handleInstall}>安装</Button>
        <button
          type="button"
          onClick={handleDismiss}
          className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-600"
          aria-label="关闭安装提示"
        >
          <Icon name="x" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
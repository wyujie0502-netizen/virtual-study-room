import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icon, { cx } from './Icon';

const ToastContext = createContext(null);

const TONES = {
  success: { icon: 'checkCircle', cls: 'border-brand-200 bg-brand-50 text-brand-800' },
  error: { icon: 'alertCircle', cls: 'border-rose-200 bg-rose-50 text-rose-700' },
  info: { icon: 'info', cls: 'border-sky-200 bg-sky-50 text-sky-800' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((message, type = 'info', duration = 3200) => {
    if (!message) return;
    const id = ++idRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => dismiss(id), duration);
  }, [dismiss]);

  const api = useMemo(() => ({
    push,
    success: (msg) => push(msg, 'success'),
    error: (msg) => push(msg, 'error'),
    info: (msg) => push(msg, 'info'),
  }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {toasts.map((t) => {
          const tone = TONES[t.type] || TONES.info;
          return (
            <div
              key={t.id}
              className={cx('pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-lift animate-slide-up', tone.cls)}
            >
              <Icon name={tone.icon} className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span className="flex-1 leading-snug">{t.message}</span>
              <button onClick={() => dismiss(t.id)} className="rounded-md p-0.5 opacity-60 hover:opacity-100" aria-label="关闭提示">
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // 提供降级实现，避免单页独立渲染时报错
    return { push: () => {}, success: () => {}, error: () => {}, info: () => {} };
  }
  return ctx;
}
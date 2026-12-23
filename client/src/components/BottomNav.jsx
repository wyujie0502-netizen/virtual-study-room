import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import Icon, { cx } from './Icon';

const TABS = [
  { key: 'home', to: '/home', label: '主页', icon: 'home', match: ['/home'] },
  { key: 'lobby', to: '/lobby', label: '大厅', icon: 'bookOpen', match: ['/lobby'] },
  { key: 'friends', to: '/friends', label: '好友', icon: 'users', match: ['/friends'] },
];

export function useSocialSummary() {
  const { getSocket, connected } = useSocket();
  const [summary, setSummary] = useState({ pendingRequests: 0, unreadMessages: 0, pendingInvites: 0, total: 0 });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get('/friends/summary');
        if (!cancelled) setSummary(res.data || {});
      } catch (e) { /* 忽略：不阻塞主流程 */ }
    }
    load();
    const timer = setInterval(load, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!connected) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;
    let debounce = null;
    const refresh = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(async () => {
        try {
          const res = await api.get('/friends/summary');
          setSummary(res.data || {});
        } catch (e) { /* ignore */ }
      }, 250);
    };
    const events = ['social:refresh', 'private:message', 'room:invite', 'friend:request', 'friend:accepted'];
    events.forEach((ev) => socket.on(ev, refresh));
    return () => {
      events.forEach((ev) => socket.off(ev, refresh));
      if (debounce) clearTimeout(debounce);
    };
  }, [connected, getSocket]);

  return summary;
}

export default function BottomNav({ active }) {
  const location = useLocation();
  const { pendingRequests = 0, pendingInvites = 0, unreadMessages = 0 } = useSocialSummary();
  const friendBadge = pendingRequests + pendingInvites + unreadMessages;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200/70 bg-cream/95 backdrop-blur-xl md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="底部主导航"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-3 px-3">
        {TABS.map((tab) => {
          const isActive = active ? active === tab.key : tab.match.some((p) => location.pathname.startsWith(p));
          return (
            <Link
              key={tab.key}
              to={tab.to}
              className={cx(
                'relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition',
                isActive ? 'text-brand-800' : 'text-ink-400 hover:text-ink-600'
              )}
            >
              <span className={cx(
                'relative flex h-7 w-12 items-center justify-center rounded-xl transition',
                isActive && 'bg-brand-50'
              )}>
                <Icon name={tab.icon} className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.1 : 1.8} />
                {tab.key === 'friends' && friendBadge > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white">
                    {friendBadge > 99 ? '99+' : friendBadge}
                  </span>
                )}
              </span>
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';
import Icon, { cx } from './Icon';
import { Avatar, IconButton } from './ui';
import { useToast } from './Toast';

export default function AppHeader({ active = 'home', onAdmin }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  const links = [
    { key: 'home', to: '/home', label: '个人主页', icon: 'home' },
    { key: 'lobby', to: '/lobby', label: '自习大厅', icon: 'bookOpen' },
    { key: 'friends', to: '/friends', label: '好友', icon: 'users' },
  ];

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/');
  };

  const copyFriendCode = async () => {
    const code = user?.friend_code;
    if (!code) return;
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(code);
      else {
        const ta = document.createElement('textarea');
        ta.value = code; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      }
      toast.success('好友码已复制');
    } catch (e) {
      toast.error('复制失败');
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-ink-200/60 bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <Link to="/home" aria-label="返回个人主页" className="rounded-xl">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 rounded-xl border border-ink-200/70 bg-white/60 p-1 md:flex">
          {links.map((item) => (
            <Link
              key={item.key}
              to={item.to}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition',
                active === item.key
                  ? 'bg-white text-ink-900 shadow-sm'
                  : 'text-ink-500 hover:text-ink-800'
              )}
            >
              <Icon name={item.icon} className="h-4 w-4" />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {user?.is_admin === 1 && onAdmin && (
            <button
              type="button"
              onClick={onAdmin}
              className="hidden h-9 items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3 text-xs font-medium text-ink-600 transition hover:bg-ink-50 sm:inline-flex"
            >
              <Icon name="shieldCheck" className="h-4 w-4" />
              <span className="hidden lg:inline">管理面板</span>
            </button>
          )}
          <div className="hidden items-center gap-2 sm:flex">
            <Avatar nickname={user?.nickname} size="sm" />
            <span className="max-w-[8rem] truncate text-sm font-medium text-ink-700">{user?.nickname}</span>
          </div>
          <IconButton icon="logOut" label="退出登录" onClick={handleLogout} className="hidden sm:inline-flex" />
          {/* 移动端头像菜单 */}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-2xl md:hidden"
            aria-label="打开个人菜单"
            aria-expanded={menuOpen}
          >
            <Avatar nickname={user?.nickname} size="md" />
          </button>
        </div>
      </div>

      {menuOpen && (
        <>
          <button
            type="button"
            aria-label="关闭菜单"
            className="fixed inset-0 z-40 cursor-default bg-ink-900/20 md:hidden"
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute right-4 top-14 z-50 w-64 animate-scale-in rounded-2xl border border-ink-200/80 bg-cream p-3 shadow-lift md:hidden">
            <div className="flex items-center gap-3 rounded-xl bg-white/70 p-3">
              <Avatar nickname={user?.nickname} size="md" className="ring-0" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink-900">{user?.nickname}</p>
                <button
                  type="button"
                  onClick={copyFriendCode}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-400"
                >
                  好友码 <span className="font-mono font-semibold tracking-wider text-brand-700">{user?.friend_code || '------'}</span>
                  <Icon name="link" className="h-3 w-3" />
                </button>
              </div>
            </div>
            <div className="mt-2 space-y-1">
              {[
                { label: '个人主页', icon: 'home', to: '/home' },
                { label: '自习大厅', icon: 'bookOpen', to: '/lobby' },
                { label: '好友与私聊', icon: 'users', to: '/friends' },
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm text-ink-700 transition hover:bg-white"
                >
                  <Icon name={item.icon} className="h-4 w-4 text-brand-700" />
                  {item.label}
                </Link>
              ))}
              {user?.is_admin === 1 && onAdmin && (
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); onAdmin(); }}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm text-ink-700 transition hover:bg-white"
                >
                  <Icon name="shieldCheck" className="h-4 w-4 text-brand-700" />
                  管理面板
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm text-rose-600 transition hover:bg-rose-50"
              >
                <Icon name="logOut" className="h-4 w-4" />
                退出登录
              </button>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
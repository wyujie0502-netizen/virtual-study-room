import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';
import Icon, { cx } from './Icon';
import { Avatar, IconButton } from './ui';

export default function AppHeader({ active = 'home', onAdmin }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const links = [
    { key: 'home', to: '/home', label: '个人主页', icon: 'barChart' },
    { key: 'lobby', to: '/lobby', label: '自习大厅', icon: 'bookOpen' },
  ];

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-ink-200/60 bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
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
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3 text-xs font-medium text-ink-600 transition hover:bg-ink-50"
            >
              <Icon name="shieldCheck" className="h-4 w-4" />
              <span className="hidden sm:inline">管理面板</span>
            </button>
          )}
          <div className="hidden items-center gap-2 sm:flex">
            <Avatar nickname={user?.nickname} size="sm" />
            <span className="max-w-[8rem] truncate text-sm font-medium text-ink-700">{user?.nickname}</span>
          </div>
          <IconButton icon="logOut" label="退出登录" onClick={handleLogout} />
        </div>
      </div>

      {/* 移动端导航 */}
      <nav className="flex items-center gap-1 border-t border-ink-200/50 px-4 py-2 md:hidden">
        {links.map((item) => (
          <Link
            key={item.key}
            to={item.to}
            className={cx(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition',
              active === item.key ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
            )}
          >
            <Icon name={item.icon} className="h-4 w-4" />
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
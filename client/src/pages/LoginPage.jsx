import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { safeRedirect } from '../utils/redirect';
import AuthLayout from '../components/AuthLayout';
import { Button, Input } from '../components/ui';
import Icon from '../components/Icon';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirect = new URLSearchParams(location.search).get('redirect');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!nickname.trim() || !password) {
      return setError('请填写昵称和密码');
    }
    setLoading(true);
    try {
      await login(nickname.trim(), password);
      navigate(safeRedirect(redirect, '/lobby'));
    } catch (err) {
      setError(err.response?.data?.error || '登录失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="欢迎回来" subtitle="登录后继续今天的专注。">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700 animate-fade-in">
            <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Input
          id="login-nickname"
          label="昵称"
          type="text"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="请输入昵称"
          maxLength={20}
          autoComplete="username"
          icon="user"
          autoFocus
        />

        <Input
          id="login-password"
          label="密码"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="请输入密码"
          autoComplete="current-password"
          icon="lock"
          rightSlot={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-100 hover:text-ink-600"
              aria-label={showPassword ? '隐藏密码' : '显示密码'}
              tabIndex={-1}
            >
              <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-4 w-4" />
            </button>
          }
        />

        <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
          {loading ? '登录中...' : '进入自习室'}
          {!loading && <Icon name="arrowRight" className="h-4 w-4" />}
        </Button>
      </form>

      <p className="mt-7 text-center text-sm text-ink-500">
        还没有账户？{' '}
        <Link to={`/register${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}`} className="font-semibold text-brand-700 underline-offset-4 hover:underline">
          创建一个
        </Link>
      </p>
    </AuthLayout>
  );
}
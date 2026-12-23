import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { safeRedirect } from '../utils/redirect';
import api from '../services/api';
import AuthLayout from '../components/AuthLayout';
import { Button, Input } from '../components/ui';
import Icon from '../components/Icon';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirect = new URLSearchParams(location.search).get('redirect');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [inviteRequired, setInviteRequired] = useState(null); // null=加载中/未知，true=必填，false=未开启
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get('/auth/config')
      .then((res) => setInviteRequired(Boolean(res.data.registerRequiresCode)))
      .catch(() => { /* 获取失败时保留邀请码输入框可选展示 */ });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!nickname.trim()) return setError('请输入昵称');
    if (nickname.trim().length < 2) return setError('昵称至少 2 个字符');
    if (nickname.trim().length > 20) return setError('昵称最多 20 个字符');
    if (password.length < 6) return setError('密码至少 6 位');
    if (password !== confirmPassword) return setError('两次密码输入不一致');
    if (inviteRequired && !inviteCode.trim()) return setError('请输入邀请码');

    setLoading(true);
    try {
      await register(nickname.trim(), password, inviteCode.trim());
      navigate(safeRedirect(redirect, '/lobby'));
    } catch (err) {
      setError(err.response?.data?.error || '注册失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((v) => !v)}
      className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-100 hover:text-ink-600"
      aria-label={showPassword ? '隐藏密码' : '显示密码'}
      tabIndex={-1}
    >
      <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-4 w-4" />
    </button>
  );

  return (
    <AuthLayout title="创建一张书桌" subtitle="注册一个账户，开始记录每一次专注。">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700 animate-fade-in">
            <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Input
          id="register-nickname"
          label="昵称"
          type="text"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="2-20 个字符"
          maxLength={20}
          autoComplete="username"
          icon="user"
          autoFocus
        />

        <Input
          id="register-password"
          label="密码"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="至少 6 位"
          maxLength={64}
          autoComplete="new-password"
          icon="lock"
          rightSlot={passwordToggle}
        />

        <Input
          id="register-confirm"
          label="确认密码"
          type={showPassword ? 'text' : 'password'}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="再次输入密码"
          maxLength={64}
          autoComplete="new-password"
          icon="lock"
        />

        {inviteRequired !== false && (
          <Input
            id="register-invite"
            label={`邀请码${inviteRequired ? '' : '（如已开启）'}`}
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder={inviteRequired ? '请输入管理员提供的邀请码' : '如管理员开启了邀请码注册，请填写'}
            maxLength={64}
            autoComplete="off"
            icon="key"
            hint={inviteRequired ? '当前站点已开启邀请码注册' : undefined}
          />
        )}

        <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
          {loading ? '注册中...' : '注册并进入'}
          {!loading && <Icon name="arrowRight" className="h-4 w-4" />}
        </Button>
      </form>

      <p className="mt-7 text-center text-sm text-ink-500">
        已有账户？{' '}
        <Link to={`/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}`} className="font-semibold text-brand-700 underline-offset-4 hover:underline">
          直接登录
        </Link>
      </p>
    </AuthLayout>
  );
}
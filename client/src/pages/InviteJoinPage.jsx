import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../services/api';
import Icon from '../components/Icon';
import { Button, Card, RoomTypeBadge, Skeleton } from '../components/ui';
import { LogoMark } from '../components/Logo';

export default function InviteJoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [room, setRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.get(`/rooms/invite/${token}`)
      .then((res) => { if (!cancelled) setRoom(res.data.room); })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.error || '邀请链接无效'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);

  const handleJoin = async () => {
    setJoining(true);
    setError('');
    try {
      const res = await api.post(`/rooms/invite/${token}/join`, {});
      navigate(`/room/${res.data.room.id}`, { state: { roomData: res.data.room } });
    } catch (err) {
      setError(err.response?.data?.error || '加入失败');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-paper px-4 py-10">
      <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-brand-200/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-amber-200/30 blur-3xl" />
      <div className="relative w-full max-w-md animate-slide-up">
        <div className="mb-5 flex justify-center"><LogoMark className="h-12 w-12" /></div>
        {loading ? (
          <Card className="space-y-4">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </Card>
        ) : !room ? (
          <Card className="text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600">
              <Icon name="alertCircle" className="h-6 w-6" />
            </div>
            <p className="text-lg font-semibold text-ink-900">邀请链接已失效</p>
            <p className="mt-2 text-sm text-ink-400">{error || '房主可能已经重置了邀请链接。'}</p>
            <Button className="mt-5 w-full" onClick={() => navigate('/lobby')}>去自习大厅</Button>
          </Card>
        ) : (
          <Card className="overflow-hidden p-0">
            <div className="bg-brand-800 px-6 py-7 text-cream">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-brand-200">房主专属邀请</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight">{room.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-brand-100">
                <span>房主 {room.creator_nickname}</span>
                <span className="opacity-50">·</span>
                <span>房间码 <span className="font-mono font-semibold tracking-widest text-amber-200">{room.room_code}</span></span>
              </div>
            </div>
            <div className="p-6">
              <div className="flex flex-wrap items-center gap-2">
                <RoomTypeBadge room={room} />
                <span className="text-xs text-ink-400">{room.member_count} / 8 人</span>
              </div>
              <div className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-800">
                {room.has_password
                  ? '这是房主发出的专属邀请链接，进入密码房不需要再输入密码；链接被房主重置后会失效。'
                  : '这是房主发出的专属邀请链接，点击即可直接进入房间。'}
              </div>
              {error && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                  <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <Button size="lg" className="mt-5 w-full" onClick={handleJoin} loading={joining}>
                <Icon name="arrowRight" className="h-4 w-4" />
                {joining ? '正在进入...' : '免密进入房间'}
              </Button>
              <button
                type="button"
                onClick={() => navigate('/home')}
                className="mt-3 w-full py-2 text-center text-xs text-ink-400 transition hover:text-ink-600"
              >
                先回个人主页
              </button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
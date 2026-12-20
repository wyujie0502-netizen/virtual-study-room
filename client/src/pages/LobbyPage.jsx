import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import AppHeader from '../components/AppHeader';
import Icon, { cx } from '../components/Icon';
import {
  Avatar, Badge, Button, ConfirmDialog, EmptyState, Input, Modal, RoomTypeBadge, Skeleton, Toggle,
} from '../components/ui';
import { useToast } from '../components/Toast';

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'open', label: '有空位' },
  { key: 'public', label: '公开房' },
  { key: 'password', label: '密码房' },
];

function LobbySkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="surface p-5">
          <div className="flex items-start justify-between">
            <Skeleton className="h-11 w-11 rounded-xl" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="mt-4 h-5 w-2/3" />
          <Skeleton className="mt-2 h-4 w-1/2" />
          <Skeleton className="mt-5 h-2 w-full rounded-full" />
          <Skeleton className="mt-4 h-8 w-28" />
        </div>
      ))}
    </div>
  );
}

export default function LobbyPage() {
  const { user } = useAuth();
  const { getSocket, connected } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [rooms, setRooms] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState('all');

  const [showCreate, setShowCreate] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  const [joinTarget, setJoinTarget] = useState(null);
  const [joinPassword, setJoinPassword] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);

  const [showAdmin, setShowAdmin] = useState(false);
  const [adminTab, setAdminTab] = useState('rooms');
  const [adminRooms, setAdminRooms] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [backups, setBackups] = useState([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [downloading, setDownloading] = useState(null);

  const [confirmState, setConfirmState] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // 支持从其他页面跳转时自动打开创建弹窗
  useEffect(() => {
    if (location.state?.openCreate) {
      setShowCreate(true);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, []);

  // 获取房间列表
  const fetchRooms = async () => {
    try {
      const res = await api.get('/rooms');
      setRooms(res.data.rooms);
    } catch (err) {
      console.error('获取房间列表失败:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();
    // 低频轮询兜底（正常情况下由 socket 的 rooms:changed 实时推送刷新）
    const timer = setInterval(fetchRooms, 30000);
    return () => clearInterval(timer);
  }, []);

  // 大厅实时刷新：创建/加入/离开/删除/关闭房间时，服务端推送 rooms:changed（250ms 防抖合并）
  useEffect(() => {
    if (!connected) return;
    const socket = getSocket();
    if (!socket) return;
    let debounceTimer = null;
    const onRoomsChanged = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => { fetchRooms(); }, 250);
    };
    socket.on('rooms:changed', onRoomsChanged);
    return () => {
      socket.off('rooms:changed', onRoomsChanged);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [connected, getSocket]);

  // 创建房间
  const handleCreate = async (e) => {
    e.preventDefault();
    setCreateError('');
    if (!roomName.trim()) return setCreateError('请输入房间名称');

    setCreating(true);
    try {
      const body = { name: roomName.trim(), is_private: isPrivate };
      if (isPrivate && roomPassword.trim()) {
        body.password = roomPassword.trim();
      }
      const res = await api.post('/rooms', body);
      setShowCreate(false);
      setRoomName('');
      setIsPrivate(false);
      setRoomPassword('');
      navigate(`/room/${res.data.room.id}`, { state: { roomData: res.data.room } });
    } catch (err) {
      setCreateError(err.response?.data?.error || '创建失败');
    } finally {
      setCreating(false);
    }
  };

  // 点击房间卡片 → 弹出确认框
  const handleRoomClick = (room) => {
    setJoinTarget(room);
    setJoinPassword('');
    setJoinError('');
  };

  // 确认加入房间
  const handleConfirmJoin = async () => {
    if (!joinTarget) return;
    const { id, has_password } = joinTarget;

    setJoinError('');
    setJoining(true);
    try {
      const body = {};
      if (has_password) {
        if (!joinPassword.trim()) {
          setJoinError('请输入房间密码');
          setJoining(false);
          return;
        }
        body.password = joinPassword.trim();
      }

      const res = await api.post(`/rooms/${id}/join`, body);
      navigate(`/room/${id}`, { state: { roomData: res.data.room, password: body.password || null } });
    } catch (err) {
      setJoinError(err.response?.data?.error || '加入失败');
    } finally {
      setJoining(false);
    }
  };

  // 删除房间（使用自定义确认弹窗）
  const handleDeleteRoom = (e, room) => {
    e.stopPropagation();
    setConfirmState({ type: 'delete', room });
  };

  // 复制邀请链接：朋友打开后直接进入该房间（密码房会在房间页弹出密码输入）
  const handleCopyInvite = async (e, room) => {
    e.stopPropagation();
    const url = `${window.location.origin}/room/${room.id}`;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedId(room.id);
      toast.success('邀请链接已复制');
      setTimeout(() => setCopiedId((cur) => (cur === room.id ? null : cur)), 2000);
    } catch (err) {
      toast.error('复制失败，请手动复制地址栏链接');
    }
  };

  // 打开管理面板
  const handleOpenAdmin = async () => {
    setShowAdmin(true);
    setAdminTab('rooms');
    setAdminLoading(true);
    setBackupError('');
    try {
      const [roomsRes, usersRes, backupsRes] = await Promise.all([
        api.get('/admin/rooms'),
        api.get('/admin/users'),
        api.get('/admin/backups'),
      ]);
      setAdminRooms(roomsRes.data.rooms || []);
      setAdminUsers(usersRes.data.users || []);
      setBackups(backupsRes.data.backups || []);
    } catch (err) {
      console.error('获取管理数据失败:', err);
      toast.error('获取管理数据失败');
    } finally {
      setAdminLoading(false);
    }
  };

  // 管理员立即备份 SQLite 数据库
  const handleCreateBackup = async () => {
    setBackupError('');
    setBackupLoading(true);
    try {
      const res = await api.post('/admin/backup');
      const created = res.data.backup;
      setBackups((prev) => [created, ...prev.filter((b) => b.filename !== created.filename)].slice(0, 7));
      toast.success('数据库备份已创建');
    } catch (err) {
      const msg = err.response?.data?.error || '备份失败';
      setBackupError(msg);
      toast.error(msg);
    } finally {
      setBackupLoading(false);
    }
  };

  // 管理员下载备份文件
  const handleDownloadBackup = async (filename) => {
    setBackupError('');
    setDownloading(filename);
    try {
      const res = await api.get(`/admin/backups/${encodeURIComponent(filename)}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const msg = err.response?.data?.error || '下载备份失败';
      setBackupError(msg);
      toast.error(msg);
    } finally {
      setDownloading(null);
    }
  };

  // 管理员强制关闭房间
  const handleAdminCloseRoom = (room) => {
    setConfirmState({ type: 'admin-close', room });
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    const { type, room } = confirmState;
    setConfirmLoading(true);
    try {
      if (type === 'delete') {
        await api.delete(`/rooms/${room.id}`);
        toast.success(`已删除房间「${room.name}」`);
        setRooms((prev) => prev.filter((r) => r.id !== room.id));
        fetchRooms();
      } else if (type === 'admin-close') {
        await api.delete(`/admin/rooms/${room.id}`);
        setAdminRooms((prev) => prev.filter((r) => r.id !== room.id));
        toast.success(`已强制关闭房间「${room.name}」`);
        fetchRooms();
      }
      setConfirmState(null);
    } catch (err) {
      toast.error(err.response?.data?.error || (type === 'delete' ? '删除失败' : '关闭失败'));
    } finally {
      setConfirmLoading(false);
    }
  };

  const isAdmin = user?.is_admin === 1;

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      if (q && !room.name.toLowerCase().includes(q) && !(room.creator_nickname || '').toLowerCase().includes(q)) return false;
      if (filter === 'open' && room.member_count >= 8) return false;
      if (filter === 'public' && (room.is_private || room.has_password)) return false;
      if (filter === 'password' && !room.has_password) return false;
      return true;
    });
  }, [rooms, searchQuery, filter]);

  const filterCounts = useMemo(() => ({
    all: rooms.length,
    open: rooms.filter((r) => r.member_count < 8).length,
    public: rooms.filter((r) => !r.is_private && !r.has_password).length,
    password: rooms.filter((r) => r.has_password).length,
  }), [rooms]);

  const openCreateModal = () => {
    setCreateError('');
    setRoomPassword('');
    setShowCreate(true);
  };

  return (
    <div className="min-h-screen pb-20">
      <AppHeader active="lobby" onAdmin={isAdmin ? handleOpenAdmin : undefined} />

      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div className="animate-slide-up">
            <div className="flex items-center gap-2">
              <p className="eyebrow">Lobby</p>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-200/70 bg-white/70 px-2 py-0.5 text-[10px] text-ink-400">
                <span className={cx('h-1.5 w-1.5 rounded-full', connected ? 'bg-brand-500' : 'bg-amber-400')} />
                {connected ? '实时同步' : '连接中'}
              </span>
            </div>
            <h1 className="mt-2 text-[28px] font-bold tracking-tight text-ink-900 sm:text-[34px]">自习大厅</h1>
            <p className="mt-2 text-sm text-ink-400">找一间安静的房间，按自己的节奏开始专注。</p>
          </div>
          <Button size="md" onClick={openCreateModal} className="self-start sm:self-auto">
            <Icon name="plus" className="h-4 w-4" />
            创建房间
          </Button>
        </div>

        {/* 搜索与筛选 */}
        <div className="surface mt-7 flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <Input
              icon="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索房间名称或创建者..."
              inputClassName="py-2"
              aria-label="搜索房间"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition',
                  filter === f.key
                    ? 'bg-brand-700 text-cream shadow-sm'
                    : 'bg-cream text-ink-500 hover:bg-ink-100'
                )}
              >
                {f.label}
                <span className={cx('rounded-full px-1.5 py-0.5 text-[10px] leading-none', filter === f.key ? 'bg-white/20' : 'bg-white text-ink-400')}>
                  {filterCounts[f.key]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 房间列表 */}
        <div className="mt-5">
          {loading ? (
            <LobbySkeleton />
          ) : rooms.length === 0 ? (
            <div className="surface">
              <EmptyState
                icon="bookOpen"
                title="还没有自习房间"
                description="创建第一间屋子，邀请朋友一起安静地专注。"
                action={<Button onClick={openCreateModal}><Icon name="plus" className="h-4 w-4" />创建房间</Button>}
              />
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="surface">
              <EmptyState
                icon="search"
                title="没有符合条件的房间"
                description="换一个关键词，或者清除筛选条件看看。"
                action={
                  <Button variant="secondary" onClick={() => { setSearchQuery(''); setFilter('all'); }}>
                    清除筛选
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRooms.map((room) => {
                const isFull = room.member_count >= 8;
                const canDelete = room.creator_id === user?.id || isAdmin;
                return (
                  <article
                    key={room.id}
                    onClick={() => handleRoomClick(room)}
                    className="surface group relative flex cursor-pointer flex-col p-5 transition duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className={cx(
                        'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl',
                        room.has_password ? 'bg-amber-50 text-amber-700' : room.is_private ? 'bg-violet-50 text-violet-700' : 'bg-brand-50 text-brand-700'
                      )}>
                        <Icon name={room.has_password ? 'key' : room.is_private ? 'lock' : 'bookOpen'} className="h-5 w-5" />
                      </span>
                      <RoomTypeBadge room={room} />
                    </div>

                    <h3 className="mt-4 truncate text-[17px] font-semibold tracking-tight text-ink-900 transition group-hover:text-brand-700">
                      {room.name}
                    </h3>
                    <div className="mt-2 flex items-center gap-2 text-xs text-ink-400">
                      <Avatar nickname={room.creator_nickname} size="xs" className="ring-0" />
                      <span className="truncate">创建者 {room.creator_nickname}</span>
                    </div>

                    <div className="mt-5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-ink-600">
                          <Icon name="users" className="h-3.5 w-3.5 text-ink-400" />
                          {room.member_count} / 8 人
                        </span>
                        <span className={isFull ? 'text-rose-500' : 'text-ink-400'}>
                          {isFull ? '已满' : `空 ${8 - room.member_count} 席`}
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-1">
                        {Array.from({ length: 8 }).map((_, i) => (
                          <span
                            key={i}
                            className={cx(
                              'h-1.5 flex-1 rounded-full transition',
                              i < room.member_count ? (isFull ? 'bg-amber-400' : 'bg-brand-500') : 'bg-ink-100'
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-2 border-t border-ink-100 pt-3.5">
                      <button
                        onClick={(e) => handleCopyInvite(e, room)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-medium text-ink-500 transition hover:bg-brand-50 hover:text-brand-700"
                        title="复制该房间的邀请链接，发给朋友即可直接打开"
                      >
                        <Icon name={copiedId === room.id ? 'check' : 'link'} className="h-3.5 w-3.5" />
                        {copiedId === room.id ? '已复制链接' : '复制邀请链接'}
                      </button>
                      <div className="flex items-center gap-1">
                        {canDelete && (
                          <button
                            onClick={(e) => handleDeleteRoom(e, room)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-300 transition hover:bg-rose-50 hover:text-rose-600"
                            title="删除房间"
                            aria-label={`删除房间 ${room.name}`}
                          >
                            <Icon name="trash" className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-brand-700">
                          {isFull ? '查看' : '加入'}
                          <Icon name="arrowRight" className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {rooms.length > 0 && (
          <p className="mt-5 text-center text-xs text-ink-300">
            显示 {filteredRooms.length} / {rooms.length} 个房间 · 房间最多容纳 8 人
          </p>
        )}
      </main>

      {/* ====== 创建房间弹窗 ====== */}
      <Modal
        open={showCreate}
        onClose={() => { setShowCreate(false); setCreateError(''); }}
        title="创建自习房间"
        description="给屋子起个名字，邀请朋友一起安静专注。"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setShowCreate(false); setCreateError(''); }}>取消</Button>
            <Button type="submit" form="create-room-form" loading={creating}>
              {creating ? '创建中...' : '创建并进入'}
            </Button>
          </>
        }
      >
        <form id="create-room-form" onSubmit={handleCreate} className="space-y-4">
          {createError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>{createError}</span>
            </div>
          )}
          <Input
            label="房间名称"
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="例如：考研自习室"
            maxLength={30}
            autoFocus
            icon="bookOpen"
          />
          <Toggle
            checked={isPrivate}
            onChange={setIsPrivate}
            label="设为私密房间"
            description={isPrivate && !roomPassword.trim() ? '不设密码时，仅创建者和管理员可以进入' : '不出现在公开列表中，但可通过邀请链接进入'}
          />
          {isPrivate && (
            <Input
              label="房间密码（可选）"
              type="text"
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              placeholder="输入 3 位以上密码，朋友可凭密码加入"
              maxLength={20}
              icon="key"
              hint="设密码后，拿到链接的朋友输入密码即可加入"
            />
          )}
        </form>
      </Modal>

      {/* ====== 加入房间确认弹窗 ====== */}
      <Modal
        open={Boolean(joinTarget)}
        onClose={() => { setJoinTarget(null); setJoinError(''); }}
        maxWidth="max-w-sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setJoinTarget(null); setJoinError(''); }}>取消</Button>
            <Button onClick={handleConfirmJoin} loading={joining}>
              {joining ? '加入中...' : '加入房间'}
            </Button>
          </>
        }
      >
        {joinTarget && (
          <div>
            <div className="flex items-center gap-3.5">
              <span className={cx(
                'flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl',
                joinTarget.has_password ? 'bg-amber-50 text-amber-700' : joinTarget.is_private ? 'bg-violet-50 text-violet-700' : 'bg-brand-50 text-brand-700'
              )}>
                <Icon name={joinTarget.has_password ? 'key' : joinTarget.is_private ? 'lock' : 'bookOpen'} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="truncate text-lg font-semibold tracking-tight text-ink-900">{joinTarget.name}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-400">
                  <span>创建者 {joinTarget.creator_nickname}</span>
                  <span className="text-ink-200">·</span>
                  <span>{joinTarget.member_count} / 8 人</span>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <RoomTypeBadge room={joinTarget} />
              {joinTarget.member_count >= 8 && <Badge tone="rose">当前已满</Badge>}
            </div>
            {joinTarget.has_password && (
              <div className="mt-4">
                <Input
                  label="房间密码"
                  type="text"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  placeholder="请输入房间密码"
                  maxLength={20}
                  autoFocus
                  icon="key"
                  error={joinError || undefined}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleConfirmJoin(); }}
                />
                {!joinError && <p className="mt-1.5 text-xs text-ink-400">这是一个密码房，向房间创建者要一下密码。</p>}
              </div>
            )}
            {!joinTarget.has_password && joinError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                <Icon name="alertCircle" className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>{joinError}</span>
              </div>
            )}
            {!joinTarget.has_password && joinTarget.is_private && (
              <p className="mt-4 rounded-xl bg-violet-50 px-3.5 py-2.5 text-xs leading-relaxed text-violet-700">
                这是一个私密房间。如果没有设置密码，只有创建者和管理员可以进入。
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* ====== 管理面板弹窗 ====== */}
      <Modal
        open={showAdmin}
        onClose={() => setShowAdmin(false)}
        title="管理面板"
        description="查看用户、管理房间与备份数据库"
        maxWidth="max-w-3xl"
        className="max-h-[86vh] overflow-hidden"
      >
        <div className="flex gap-1 rounded-xl border border-ink-200/70 bg-white/60 p-1">
          {[
            { key: 'rooms', label: '房间', icon: 'bookOpen', count: adminRooms.length },
            { key: 'users', label: '用户', icon: 'users', count: adminUsers.length },
            { key: 'backups', label: '数据备份', icon: 'database', count: backups.length },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setAdminTab(t.key)}
              className={cx(
                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition',
                adminTab === t.key ? 'bg-brand-700 text-cream shadow-sm' : 'text-ink-500 hover:bg-white'
              )}
            >
              <Icon name={t.icon} className="h-4 w-4" />
              {t.label}
              <span className={cx('rounded-full px-1.5 py-0.5 text-[10px]', adminTab === t.key ? 'bg-white/20' : 'bg-ink-100 text-ink-400')}>
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-5 max-h-[52vh] overflow-y-auto pr-1">
          {adminLoading ? (
            <div className="space-y-3 py-2">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
            </div>
          ) : adminTab === 'rooms' ? (
            adminRooms.length === 0 ? (
              <EmptyState icon="bookOpen" title="暂无房间" description="大厅里还没有正在使用的房间。" />
            ) : (
              <div className="space-y-2">
                {adminRooms.map((room) => (
                  <div key={room.id} className="flex items-center justify-between gap-3 rounded-xl border border-ink-200/60 bg-white px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink-800">{room.name}</span>
                        <RoomTypeBadge room={room} />
                      </div>
                      <p className="mt-1 text-xs text-ink-400">
                        创建者 {room.creator_nickname} · {room.member_count} / 8 人
                      </p>
                    </div>
                    <Button variant="danger-soft" size="xs" onClick={() => handleAdminCloseRoom(room)} className="flex-shrink-0">
                      关闭房间
                    </Button>
                  </div>
                ))}
              </div>
            )
          ) : adminTab === 'users' ? (
            adminUsers.length === 0 ? (
              <EmptyState icon="users" title="暂无用户" />
            ) : (
              <div className="space-y-2">
                {adminUsers.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-3 rounded-xl border border-ink-200/60 bg-white px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar nickname={u.nickname} size="sm" className="ring-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-ink-800">{u.nickname}</span>
                          {u.is_admin === 1 && <Badge tone="amber"><Icon name="shieldCheck" className="h-3 w-3" />管理员</Badge>}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-400">注册于 {new Date(u.created_at).toLocaleDateString('zh-CN')}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div>
              <div className="rounded-xl border border-ink-200/60 bg-white p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-medium text-ink-800">SQLite 在线备份</p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-400">
                      使用 VACUUM INTO 在线备份，包含用户、房间与全部专注记录；保留最近 7 份，建议下载到本地保存。
                    </p>
                  </div>
                  <Button size="sm" onClick={handleCreateBackup} loading={backupLoading} className="flex-shrink-0">
                    <Icon name="database" className="h-3.5 w-3.5" />
                    {backupLoading ? '备份中...' : '立即备份'}
                  </Button>
                </div>
                {backupError && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    <Icon name="alertCircle" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    <span>{backupError}</span>
                  </div>
                )}
              </div>
              <div className="mt-3 space-y-2">
                {backups.length === 0 ? (
                  <EmptyState icon="database" title="暂无备份" description="点击「立即备份」生成第一份数据库快照。" />
                ) : (
                  backups.map((b) => (
                    <div key={b.filename} className="flex items-center justify-between gap-3 rounded-xl border border-ink-200/60 bg-white px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                          <Icon name="database" className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-ink-700" title={b.filename}>{b.filename}</p>
                          <p className="mt-0.5 text-[11px] text-ink-400">{(b.size / 1024).toFixed(1)} KB</p>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => handleDownloadBackup(b.filename)}
                        loading={downloading === b.filename}
                        className="flex-shrink-0"
                      >
                        <Icon name="download" className="h-3 w-3" />
                        {downloading === b.filename ? '下载中' : '下载'}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* ====== 自定义确认弹窗 ====== */}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.type === 'delete' ? '删除房间' : '强制关闭房间'}
        description={
          confirmState?.type === 'delete'
            ? `确定要删除「${confirmState?.room?.name}」吗？房间内的成员会被移出，个人专注记录会保留。`
            : `确定要强制关闭「${confirmState?.room?.name}」吗？房间内正在进行的会话会被断开，此操作不可撤销。`
        }
        confirmText={confirmState?.type === 'delete' ? '确认删除' : '确认关闭'}
        loading={confirmLoading}
        onConfirm={executeConfirm}
        onCancel={() => { if (!confirmLoading) setConfirmState(null); }}
      />
    </div>
  );
}
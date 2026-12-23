import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import AppHeader from '../components/AppHeader';
import BottomNav from '../components/BottomNav';
import Icon, { cx } from '../components/Icon';
import {
  Avatar, Badge, Button, ConfirmDialog, EmptyState, Input, Modal, RoomTypeBadge, Skeleton,
} from '../components/ui';
import { useToast } from '../components/Toast';

const STATUS_META = {
  online: { label: '在线', dot: 'bg-emerald-500', tone: 'text-emerald-700' },
  focusing: { label: '专注中', dot: 'bg-amber-500', tone: 'text-amber-700' },
  resting: { label: '休息中', dot: 'bg-brand-500', tone: 'text-brand-700' },
  offline: { label: '离线', dot: 'bg-ink-300', tone: 'text-ink-400' },
};

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

function formatShortTime(raw) {
  if (!raw) return '';
  const d = new Date(String(raw).replace(' ', 'T') + (String(raw).endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

// ==================== 1v1 简单私聊弹窗 ====================
function PrivateChatModal({ friend, open, onClose, onChanged }) {
  const { user } = useAuth();
  const { getSocket, connected } = useSocket();
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const friendId = friend?.userId;

  useEffect(() => {
    if (!open || !friendId) return undefined;
    let cancelled = false;
    setLoading(true);
    setMessages([]);
    api.get(`/friends/chats/${friendId}/messages`, { params: { limit: 100 } })
      .then((res) => {
        if (!cancelled) setMessages(res.data.messages || []);
        onChanged?.();
      })
      .catch((err) => { if (!cancelled) toast.error(err.response?.data?.error || '加载聊天失败'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, friendId]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    if (!open || !connected || !friendId) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;
    const onMsg = (msg) => {
      if (msg.senderId !== friendId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      api.post(`/friends/chats/${friendId}/read`).then(() => onChanged?.()).catch(() => {});
    };
    socket.on('private:message', onMsg);
    return () => socket.off('private:message', onMsg);
  }, [open, connected, friendId, getSocket]);

  const handleSend = async (e) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || !friendId) return;
    setSending(true);
    try {
      const res = await api.post(`/friends/chats/${friendId}/messages`, { content });
      setMessages((prev) => (prev.some((m) => m.id === res.data.message.id) ? prev : [...prev, res.data.message]));
      setInput('');
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.error || '发送失败');
    } finally {
      setSending(false);
    }
  };

  if (!friend) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`与 ${friend.nickname} 私聊`}
      description="仅好友之间可见的 1v1 学习交流"
      maxWidth="max-w-lg"
      className="flex max-h-[86dvh] flex-col overflow-hidden sm:h-[560px]"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div ref={listRef} className="min-h-[220px] flex-1 space-y-3 overflow-y-auto rounded-xl bg-white/60 p-3.5 touch-scroll">
          {loading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-2/3" />)}</div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center text-ink-400">
              <Icon name="message" className="mb-2 h-6 w-6 text-ink-300" />
              <p className="text-sm">还没有聊过，发条消息打个招呼吧</p>
            </div>
          ) : messages.map((msg) => {
            const isMe = msg.fromMe || msg.senderId === user?.id;
            return (
              <div key={msg.id} className={cx('flex', isMe ? 'justify-end' : 'justify-start')}>
                <div className="max-w-[80%]">
                  <div className={cx(
                    'rounded-2xl px-3.5 py-2 text-sm leading-relaxed',
                    isMe ? 'rounded-br-md bg-brand-700 text-cream' : 'rounded-bl-md border border-ink-200/60 bg-white text-ink-700'
                  )}>
                    {msg.content}
                  </div>
                  <p className={cx('mt-1 text-[10px] text-ink-300', isMe && 'text-right')}>{formatShortTime(msg.createdAt)}</p>
                </div>
              </div>
            );
          })}
        </div>
        <form onSubmit={handleSend} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入消息..."
            maxLength={500}
            className="h-11 flex-1 rounded-xl border border-ink-200 bg-white px-3.5 text-sm text-ink-800 placeholder:text-ink-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
          />
          <Button type="submit" loading={sending} disabled={!input.trim()} className="flex-shrink-0 px-3.5">
            <Icon name="send" className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </Modal>
  );
}

export default function FriendsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { getSocket, connected } = useSocket();
  const [data, setData] = useState(null);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('friends');

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null);
  const [searchMessage, setSearchMessage] = useState('');
  const [requestTarget, setRequestTarget] = useState(null);
  const [requestMessage, setRequestMessage] = useState('');
  const [requestSending, setRequestSending] = useState(false);

  const [chatFriend, setChatFriend] = useState(null);
  const [invitingFriend, setInvitingFriend] = useState(null);
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteSending, setInviteSending] = useState(false);

  const [acceptInvite, setAcceptInvite] = useState(null);
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);

  const [confirm, setConfirm] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [fRes, iRes] = await Promise.all([api.get('/friends'), api.get('/invites')]);
      setData(fRes.data);
      setInvites(iRes.data.invites || []);
    } catch (err) {
      toast.error(err.response?.data?.error || '加载好友数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  useEffect(() => {
    if (!connected) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;
    let timer = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fetchAll, 300);
    };
    const events = ['social:refresh', 'friend:request', 'friend:accepted', 'room:invite', 'private:message'];
    events.forEach((ev) => socket.on(ev, refresh));
    return () => {
      events.forEach((ev) => socket.off(ev, refresh));
      if (timer) clearTimeout(timer);
    };
  }, [connected, getSocket, fetchAll]);

  const incoming = data?.incomingRequests || [];
  const outgoing = data?.outgoingRequests || [];
  const friends = data?.friends || [];
  const blocked = data?.blocked || [];
  const myRoom = data?.myRoom;
  const pendingInvites = invites.filter((i) => i.status === 'pending');

  const tabs = useMemo(() => [
    { key: 'friends', label: '好友', count: friends.length },
    { key: 'requests', label: '申请', count: incoming.length, alert: incoming.length > 0 },
    { key: 'invites', label: '房间邀请', count: pendingInvites.length, alert: pendingInvites.length > 0 },
    { key: 'blocked', label: '黑名单', count: blocked.length },
  ], [friends.length, incoming.length, pendingInvites.length, blocked.length]);

  const handleCopy = async (text, label) => {
    try { await copyText(text); toast.success(`${label}已复制`); }
    catch { toast.error('复制失败，请手动复制'); }
  };

  const handleSearch = async (e) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return toast.error('请输入好友码或完整昵称');
    setSearching(true);
    setSearchResult(null);
    try {
      const res = await api.get('/friends/search', { params: { q } });
      setSearchResult(res.data);
    } catch (err) {
      toast.error(err.response?.data?.error || '搜索失败');
    } finally {
      setSearching(false);
    }
  };

  const openRequestModal = (user) => {
    setRequestTarget(user);
    setRequestMessage('');
  };

  const handleSendRequest = async () => {
    if (!requestTarget) return;
    setRequestSending(true);
    try {
      const res = await api.post('/friends/requests', { userId: requestTarget.id, message: requestMessage.trim() });
      toast.success(res.data.autoAccepted ? '对方也向你发过申请，已自动成为好友' : '好友申请已发送');
      setRequestTarget(null);
      setSearchMessage(res.data.autoAccepted ? '已自动成为好友' : '已发送申请，等待对方处理');
      await fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.error || '发送申请失败');
    } finally {
      setRequestSending(false);
    }
  };

  const handleAcceptRequest = async (id) => {
    try {
      await api.post(`/friends/requests/${id}/accept`);
      toast.success('已同意好友申请');
      await fetchAll();
    } catch (err) { toast.error(err.response?.data?.error || '操作失败'); }
  };

  const handleRejectRequest = async (id) => {
    try {
      await api.post(`/friends/requests/${id}/reject`);
      toast.success('已拒绝好友申请');
      await fetchAll();
    } catch (err) { toast.error(err.response?.data?.error || '操作失败'); }
  };

  const handleWithdraw = async (id) => {
    try {
      await api.delete(`/friends/requests/${id}`);
      toast.success('已撤回申请');
      await fetchAll();
    } catch (err) { toast.error(err.response?.data?.error || '撤回失败'); }
  };

  const handleSendRoomInvite = async () => {
    if (!invitingFriend || !myRoom) return;
    setInviteSending(true);
    try {
      await api.post(`/rooms/${myRoom.id}/invites`, { inviteeId: invitingFriend.userId, message: inviteMessage.trim() });
      toast.success(`已邀请 ${invitingFriend.nickname} 进入「${myRoom.name}」`);
      setInvitingFriend(null);
      setInviteMessage('');
      await fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.error || '邀请失败');
    } finally {
      setInviteSending(false);
    }
  };

  const handleAcceptInviteClick = (inv) => {
    if (inv.requiresPassword) {
      setAcceptInvite(inv);
      setInvitePassword('');
      setInviteError('');
    } else {
      submitAcceptInvite(inv, '');
    }
  };

  const submitAcceptInvite = async (inv, password) => {
    setInviteLoading(true);
    setInviteError('');
    try {
      const res = await api.post(`/invites/${inv.id}/accept`, password ? { password } : {});
      toast.success(`已加入「${inv.roomName}」`);
      setAcceptInvite(null);
      navigate(`/room/${res.data.room.id}`, { state: { roomData: res.data.room } });
    } catch (err) {
      const msg = err.response?.data?.error || '接受邀请失败';
      if (acceptInvite) setInviteError(msg);
      else toast.error(msg);
    } finally {
      setInviteLoading(false);
    }
  };

  const handleDeclineInvite = async (inv) => {
    try {
      await api.post(`/invites/${inv.id}/decline`);
      toast.success('已拒绝邀请');
      await fetchAll();
    } catch (err) { toast.error(err.response?.data?.error || '操作失败'); }
  };

  const executeConfirm = async () => {
    if (!confirm) return;
    setConfirmLoading(true);
    try {
      if (confirm.type === 'delete') {
        await api.delete(`/friends/${confirm.friend.userId}`);
        toast.success(`已删除好友 ${confirm.friend.nickname}`);
      } else if (confirm.type === 'block') {
        await api.post(`/friends/block/${confirm.friend.userId}`);
        toast.success(`已拉黑 ${confirm.friend.nickname}`);
      } else if (confirm.type === 'unblock') {
        await api.delete(`/friends/block/${confirm.user.userId}`);
        toast.success('已解除拉黑');
      }
      setConfirm(null);
      await fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.error || '操作失败');
    } finally {
      setConfirmLoading(false);
    }
  };

  const relationText = (r) => ({
    friend: '已经是好友',
    pending_out: '申请已发送，等待对方处理',
    pending_in: '对方已向你发过申请，请到「申请」页处理',
    blocked_by_me: '你已拉黑该用户',
    blocked: '无法添加该用户',
    none: '',
    self: '这是你自己',
  }[r] || '');

  return (
    <div className="min-h-screen pb-24 md:pb-20">
      <AppHeader active="friends" />
      <main className="mx-auto max-w-4xl px-4 pt-6 sm:px-6 sm:pt-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="animate-slide-up">
            <p className="eyebrow">Friends</p>
            <h1 className="mt-2 text-[26px] font-bold tracking-tight text-ink-900 sm:text-[32px]">好友与学习搭子</h1>
            <p className="mt-2 text-sm text-ink-400">加好友、串门进房间、发定向邀请，或者简单聊两句。</p>
          </div>
          <div className="surface flex items-center justify-between gap-4 px-4 py-3 sm:justify-start">
            <div>
              <p className="text-[11px] text-ink-400">我的好友码</p>
              <p className="mt-0.5 font-mono text-xl font-bold tracking-[0.2em] text-brand-800">{data?.myCode || '------'}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => handleCopy(data?.myCode, '好友码')} disabled={!data?.myCode}>
              <Icon name="link" className="h-3.5 w-3.5" />复制
            </Button>
          </div>
        </div>

        {/* 搜索好友 */}
        <form onSubmit={handleSearch} className="surface mt-6 p-4">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="flex-1">
              <Input
                icon="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="输入 6 位好友码，或对方的完整昵称"
                inputClassName="py-2"
                aria-label="搜索好友"
                maxLength={20}
              />
            </div>
            <Button type="submit" loading={searching} className="sm:w-auto">
              <Icon name="search" className="h-4 w-4" />精确搜索
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-ink-400">只支持好友码或完整昵称精确匹配，不做模糊搜索，避免打扰别人。</p>

          {searchResult && (
            <div className="mt-4 rounded-2xl border border-ink-200/70 bg-white p-4">
              {!searchResult.user ? (
                <p className="text-sm text-ink-500">{searchResult.isSelf ? '这是你自己的好友码，把它发给朋友吧。' : '没有找到这个用户，请核对好友码或完整昵称。'}</p>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar nickname={searchResult.user.nickname} size="md" className="ring-0" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink-900">{searchResult.user.nickname}</p>
                      <p className="mt-0.5 text-xs text-ink-400">好友码 <span className="font-mono font-semibold tracking-wider text-brand-700">{searchResult.user.friend_code}</span></p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {searchResult.relation === 'none' && (
                      <Button size="sm" onClick={() => openRequestModal(searchResult.user)}>
                        <Icon name="plus" className="h-3.5 w-3.5" />加好友
                      </Button>
                    )}
                    {searchResult.relation === 'pending_in' && (
                      <Button size="sm" variant="soft" onClick={() => setTab('requests')}>去处理申请</Button>
                    )}
                    {searchResult.relation !== 'none' && searchResult.relation !== 'pending_in' && (
                      <span className="text-xs text-ink-400">{relationText(searchResult.relation)}</span>
                    )}
                  </div>
                </div>
              )}
              {searchMessage && <p className="mt-3 text-xs text-brand-700">{searchMessage}</p>}
            </div>
          )}
        </form>

        {/* 分段标签 */}
        <div className="mt-5 flex gap-1 overflow-x-auto rounded-2xl border border-ink-200/70 bg-white/60 p-1 touch-scroll">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cx(
                'inline-flex min-h-[42px] flex-1 flex-shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium transition',
                tab === t.key ? 'bg-brand-700 text-cream shadow-sm' : 'text-ink-500 hover:bg-white'
              )}
            >
              {t.label}
              {t.count > 0 && (
                <span className={cx(
                  'rounded-full px-1.5 py-0.5 text-[10px] leading-none',
                  t.alert ? 'bg-rose-500 text-white' : (tab === t.key ? 'bg-white/20 text-cream' : 'bg-ink-100 text-ink-500')
                )}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
          ) : tab === 'friends' ? (
            friends.length === 0 ? (
              <div className="surface">
                <EmptyState
                  icon="users"
                  title="还没有好友"
                  description="把你的好友码发给朋友，或者在上方输入对方的好友码 / 完整昵称添加。"
                />
              </div>
            ) : (
              <div className="space-y-3">
                {friends.map((f) => {
                  const meta = STATUS_META[f.status] || STATUS_META.offline;
                  const inSameRoom = myRoom && f.room && myRoom.id === f.room.id;
                  return (
                    <div key={f.userId} className="surface p-4">
                      <div className="flex items-start gap-3">
                        <div className="relative flex-shrink-0">
                          <Avatar nickname={f.nickname} size="md" className="ring-0" />
                          <span className={cx('absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white', meta.dot)} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-semibold text-ink-900">{f.nickname}</span>
                            <span className={cx('text-xs font-medium', meta.tone)}>{meta.label}</span>
                            {f.unreadCount > 0 && <Badge tone="rose">{f.unreadCount} 条未读</Badge>}
                          </div>
                          <p className="mt-1 text-xs text-ink-400">
                            好友码 <span className="font-mono tracking-wider text-ink-500">{f.friend_code}</span>
                            {f.room && (
                              <>
                                <span className="mx-1.5 text-ink-200">·</span>
                                在房间「{f.room.name}」<span className="ml-1 font-mono text-brand-700">{f.room.room_code}</span>
                              </>
                            )}
                          </p>
                          {f.lastMessage && (
                            <p className="mt-1.5 truncate text-xs text-ink-400">
                              {f.lastMessage.fromMe ? '我：' : ''}{f.lastMessage.content}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-ink-100 pt-3">
                        <Button variant="soft" size="sm" onClick={() => setChatFriend(f)}>
                          <Icon name="message" className="h-3.5 w-3.5" />私聊{f.unreadCount > 0 ? `（${f.unreadCount}）` : ''}
                        </Button>
                        {f.room && !inSameRoom && (
                          <Button variant="secondary" size="sm" onClick={() => navigate(`/room/${f.room.id}`)}>
                            <Icon name="arrowRight" className="h-3.5 w-3.5" />去TA房间
                          </Button>
                        )}
                        {myRoom && !inSameRoom && (
                          <Button variant="secondary" size="sm" onClick={() => { setInvitingFriend(f); setInviteMessage(''); }}>
                            <Icon name="plus" className="h-3.5 w-3.5" />邀请进我房间
                          </Button>
                        )}
                        {myRoom && inSameRoom && <Badge tone="green">已在你房间</Badge>}
                        <button
                          type="button"
                          onClick={() => setConfirm({ type: 'delete', friend: f })}
                          className="ml-auto inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Icon name="trash" className="h-3.5 w-3.5" />删除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirm({ type: 'block', friend: f })}
                          className="inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Icon name="lock" className="h-3.5 w-3.5" />拉黑
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'requests' ? (
            <div className="space-y-5">
              <section>
                <h2 className="mb-2.5 text-sm font-semibold text-ink-700">收到的申请 {incoming.length > 0 && <span className="text-rose-500">({incoming.length})</span>}</h2>
                {incoming.length === 0 ? (
                  <div className="surface px-4 py-8 text-center text-sm text-ink-400">还没有收到好友申请</div>
                ) : (
                  <div className="space-y-2.5">
                    {incoming.map((r) => (
                      <div key={r.id} className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar nickname={r.from.nickname} size="md" className="ring-0" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink-900">{r.from.nickname}</p>
                            <p className="mt-0.5 text-xs text-ink-400">好友码 <span className="font-mono tracking-wider text-brand-700">{r.from.friend_code}</span></p>
                            {r.message && <p className="mt-1.5 rounded-lg bg-cream px-2.5 py-1.5 text-xs text-ink-600">“{r.message}”</p>}
                          </div>
                        </div>
                        <div className="flex gap-2 sm:flex-shrink-0">
                          <Button size="sm" onClick={() => handleAcceptRequest(r.id)}>同意</Button>
                          <Button size="sm" variant="secondary" onClick={() => handleRejectRequest(r.id)}>拒绝</Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section>
                <h2 className="mb-2.5 text-sm font-semibold text-ink-700">我发出的申请</h2>
                {outgoing.length === 0 ? (
                  <div className="surface px-4 py-8 text-center text-sm text-ink-400">没有等待处理的申请</div>
                ) : (
                  <div className="space-y-2.5">
                    {outgoing.map((r) => (
                      <div key={r.id} className="surface flex items-center justify-between gap-3 p-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar nickname={r.to.nickname} size="sm" className="ring-0" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink-800">{r.to.nickname}</p>
                            <p className="text-xs text-ink-400">{r.message ? `备注：${r.message}` : '等待对方处理'}</p>
                          </div>
                        </div>
                        <Button size="sm" variant="secondary" onClick={() => handleWithdraw(r.id)}>撤回</Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : tab === 'invites' ? (
            <div className="space-y-5">
              <section>
                <h2 className="mb-2.5 text-sm font-semibold text-ink-700">收到的房间邀请 {pendingInvites.length > 0 && <span className="text-rose-500">({pendingInvites.length})</span>}</h2>
                {invites.length === 0 ? (
                  <div className="surface px-4 py-8 text-center text-sm text-ink-400">还没有收到房间邀请</div>
                ) : (
                  <div className="space-y-2.5">
                    {invites.slice(0, 20).map((inv) => (
                      <div key={inv.id} className={cx('surface p-4', inv.status !== 'pending' && 'opacity-65')}>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-ink-900">{inv.roomName}</span>
                              <span className="rounded-lg bg-cream px-2 py-0.5 font-mono text-xs font-semibold tracking-widest text-brand-700">{inv.roomCode}</span>
                              {inv.requiresPassword ? <Badge tone="amber"><Icon name="key" className="h-3 w-3" />接受需密码</Badge> : <Badge tone="green">免密</Badge>}
                              {inv.status === 'accepted' && <Badge tone="green">已接受</Badge>}
                              {inv.status === 'declined' && <Badge>已拒绝</Badge>}
                              {inv.status === 'expired' && <Badge>已过期</Badge>}
                            </div>
                            <p className="mt-1.5 text-xs text-ink-400">
                              {inv.inviterNickname} 邀请你加入 · {inv.memberCount}/8 人 · 有效期至 {String(inv.expiresAt || '').slice(0, 10)}
                            </p>
                            {inv.message && <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-xs text-ink-600">“{inv.message}”</p>}
                            {inv.requiresPassword && inv.status === 'pending' && (
                              <p className="mt-1.5 text-[11px] text-amber-700">邀请人不是房主，这是一间密码房，接受时需要输入房间密码。</p>
                            )}
                          </div>
                          {inv.status === 'pending' && (
                            <div className="flex flex-shrink-0 gap-2">
                              <Button size="sm" onClick={() => handleAcceptInviteClick(inv)}>接受</Button>
                              <Button size="sm" variant="secondary" onClick={() => handleDeclineInvite(inv)}>拒绝</Button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              {(data?.sentInvites?.length || 0) > 0 && (
                <section>
                  <h2 className="mb-2.5 text-sm font-semibold text-ink-700">我发出的邀请</h2>
                  <div className="surface divide-y divide-ink-100">
                    {data.sentInvites.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="truncate text-ink-700">邀请 <b>{s.inviteeNickname}</b> 进入「{s.roomName}」</span>
                        <span className="flex-shrink-0 text-xs text-amber-700">等待对方处理</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="surface">
              {blocked.length === 0 ? (
                <EmptyState icon="lock" title="黑名单为空" description="拉黑后对方不能向你发好友申请、邀请或私聊消息。" />
              ) : (
                <div className="divide-y divide-ink-100">
                  {blocked.map((b) => (
                    <div key={b.userId} className="flex items-center justify-between gap-3 px-4 py-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar nickname={b.nickname} size="sm" className="ring-0" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink-800">{b.nickname}</p>
                          <p className="text-xs text-ink-400">好友码 <span className="font-mono tracking-wider">{b.friend_code}</span></p>
                        </div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setConfirm({ type: 'unblock', user: b })}>解除拉黑</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <BottomNav active="friends" />

      {/* 好友申请备注弹窗 */}
      <Modal
        open={Boolean(requestTarget)}
        onClose={() => setRequestTarget(null)}
        title="发送好友申请"
        description={requestTarget ? `向 ${requestTarget.nickname} 发送好友申请` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRequestTarget(null)}>取消</Button>
            <Button onClick={handleSendRequest} loading={requestSending}>发送申请</Button>
          </>
        }
      >
        <Input
          label="验证消息（可选）"
          value={requestMessage}
          onChange={(e) => setRequestMessage(e.target.value)}
          placeholder="比如：一起备战考研，加个好友～"
          maxLength={100}
          hint={`${requestMessage.length}/100`}
        />
      </Modal>

      {/* 邀请好友进我当前房间 */}
      <Modal
        open={Boolean(invitingFriend)}
        onClose={() => setInvitingFriend(null)}
        title="邀请好友进房间"
        description={myRoom ? `邀请 ${invitingFriend?.nickname || ''} 进入「${myRoom.name}」` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setInvitingFriend(null)}>取消</Button>
            <Button onClick={handleSendRoomInvite} loading={inviteSending}>发送邀请</Button>
          </>
        }
      >
        <div className="rounded-xl bg-cream px-3.5 py-3 text-xs leading-relaxed text-ink-500">
          {myRoom?.has_password
            ? (myRoom.creator_id === undefined ? '如果你不是房主，对方接受密码房邀请时需要输入房间密码。' : '密码房：只有房主发出的邀请免密。')
            : '公开房邀请对方接受后可直接进入。邀请 7 天内有效。'}
        </div>
        <Input
          className="mt-4"
          label="留言（可选）"
          value={inviteMessage}
          onChange={(e) => setInviteMessage(e.target.value)}
          placeholder="一起来自习室学一会儿？"
          maxLength={100}
        />
      </Modal>

      {/* 需要密码的房间邀请 */}
      <Modal
        open={Boolean(acceptInvite)}
        onClose={() => setAcceptInvite(null)}
        title="输入房间密码"
        description={acceptInvite ? `「${acceptInvite.roomName}」是密码房，且这份邀请不是房主发出的` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAcceptInvite(null)}>取消</Button>
            <Button onClick={() => {
              if (!invitePassword.trim()) { setInviteError('请输入房间密码'); return; }
              submitAcceptInvite(acceptInvite, invitePassword.trim());
            }} loading={inviteLoading}>验证并加入</Button>
          </>
        }
      >
        <Input
          type="password"
          value={invitePassword}
          onChange={(e) => setInvitePassword(e.target.value)}
          placeholder="请输入房间密码"
          maxLength={20}
          autoFocus
          icon="key"
          error={inviteError || undefined}
          onKeyDown={(e) => { if (e.key === 'Enter' && invitePassword.trim()) submitAcceptInvite(acceptInvite, invitePassword.trim()); }}
        />
      </Modal>

      <PrivateChatModal friend={chatFriend} open={Boolean(chatFriend)} onClose={() => setChatFriend(null)} onChanged={fetchAll} />

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.type === 'delete' ? '删除好友' : confirm?.type === 'block' ? '拉黑用户' : '解除拉黑'}
        description={
          confirm?.type === 'delete'
            ? `确定删除好友「${confirm?.friend?.nickname}」吗？删除后双方好友关系解除，私聊记录将保留但暂时无法查看。`
            : confirm?.type === 'block'
            ? `确定拉黑「${confirm?.friend?.nickname}」吗？拉黑会同时解除好友关系，对方无法再向你发好友申请、房间邀请或私聊消息。`
            : `确定解除对「${confirm?.user?.nickname}」的拉黑吗？解除后对方可以重新向你发送好友申请。`
        }
        confirmText={confirm?.type === 'delete' ? '删除好友' : confirm?.type === 'block' ? '拉黑' : '解除拉黑'}
        tone={confirm?.type === 'unblock' ? 'primary' : 'danger'}
        loading={confirmLoading}
        onConfirm={executeConfirm}
        onCancel={() => { if (!confirmLoading) setConfirm(null); }}
      />
    </div>
  );
}
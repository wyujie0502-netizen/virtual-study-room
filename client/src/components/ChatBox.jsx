import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import Icon from './Icon';
import { Avatar, Badge, Button } from './ui';

export default function ChatBox({
  messages,
  onSend,
  dnd = false,
  dndExpanded = false,
  unreadCount = 0,
  onExpandDnd,
  onCollapseDnd,
}) {
  const { user } = useAuth();
  const [input, setInput] = useState('');
  const msgListRef = useRef(null);
  const inputRef = useRef(null);

  // 自动滚动到底部（仅滚动消息容器内，不影响页面）；勿扰收起时不渲染列表
  useEffect(() => {
    const el = msgListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, dndExpanded]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSend(input.trim());
    setInput('');
    inputRef.current?.focus();
  };

  // ====== 勿扰模式（个人本地开关）：收起聊天区，只显示新消息数量 ======
  if (dnd && !dndExpanded) {
    return (
      <div className="surface flex h-full flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3.5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-700">
            <Icon name="message" className="h-4 w-4 text-brand-700" />
            消息
          </h3>
          <Badge tone="amber"><Icon name="bellOff" className="h-3 w-3" />勿扰中</Badge>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
            <Icon name="bellOff" className="h-7 w-7" />
          </span>
          <p className="text-sm font-semibold text-ink-800">勿扰模式已开启</p>
          <p className="mt-1.5 max-w-[220px] text-xs leading-relaxed text-ink-400">
            {unreadCount > 0
              ? `有新消息 ${unreadCount} 条，点击查看`
              : '聊天区已收起，新消息不会打扰你，但消息都还在'}
          </p>
          <Button variant="secondary" size="sm" onClick={onExpandDnd} className="mt-4 border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100">
            <Icon name="eye" className="h-3.5 w-3.5" />
            查看消息{unreadCount > 0 ? `（${unreadCount} 条新消息）` : ''}
          </Button>
          <p className="mt-4 text-[11px] leading-relaxed text-ink-300">
            提示：勿扰只收起聊天区，自己的计时器到点提醒照常
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="surface flex h-full flex-col overflow-hidden">
      {/* 头部 */}
      <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-700">
          <Icon name="message" className="h-4 w-4 text-brand-700" />
          消息
          <span className="text-xs font-normal text-ink-400">{messages.length > 0 ? `${messages.length} 条` : ''}</span>
        </h3>
        {dnd && dndExpanded && (
          <button
            type="button"
            onClick={onCollapseDnd}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
            title="重新收起聊天区"
          >
            <Icon name="bellOff" className="h-3.5 w-3.5" />
            勿扰中 · 收起
          </button>
        )}
      </div>

      {/* 消息列表 */}
      <div ref={msgListRef} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 touch-scroll">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cream text-ink-300">
              <Icon name="message" className="h-5 w-5" />
            </span>
            <p className="text-sm text-ink-400">还没有消息</p>
            <p className="mt-1 text-xs text-ink-300">发一条打个招呼，或者安静地各学各的</p>
          </div>
        )}
        {messages.map((msg) => {
          const isMe = msg.userId === user?.id || msg.nickname === user?.nickname;
          return (
            <div key={msg.id} className={`message-enter flex gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
              {!isMe && <Avatar nickname={msg.nickname} size="xs" className="mt-4 ring-0" />}
              <div className={`max-w-[78%] ${isMe ? 'order-1' : ''}`}>
                {!isMe && (
                  <p className="mb-1 ml-1 text-[11px] text-ink-400">{msg.nickname}</p>
                )}
                <div
                  className={`px-3.5 py-2 text-sm leading-relaxed ${
                    isMe
                      ? 'rounded-2xl rounded-br-md bg-brand-700 text-cream'
                      : 'rounded-2xl rounded-bl-md border border-ink-200/60 bg-white text-ink-700'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 输入框 */}
      <form onSubmit={handleSubmit} className="border-t border-ink-100 bg-cream/40 p-3.5">
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="说点什么...（仅文字）"
            maxLength={500}
            className="h-10 flex-1 rounded-xl border border-ink-200 bg-white px-3.5 text-sm text-ink-800 placeholder:text-ink-300 transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
          />
          <Button type="submit" size="md" disabled={!input.trim()} className="flex-shrink-0 px-3.5">
            <Icon name="send" className="h-4 w-4" />
            <span className="hidden sm:inline">发送</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
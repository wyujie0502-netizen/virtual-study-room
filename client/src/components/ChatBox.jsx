import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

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
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col h-full">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-medium text-gray-500">💬 消息</h3>
          <span className="text-xs text-amber-600 font-medium">🔕 勿扰中</span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 min-h-[280px]">
          <div className="text-5xl mb-3">🔕</div>
          <p className="text-sm font-medium text-gray-600">勿扰模式已开启</p>
          <p className="text-xs text-gray-400 mt-1">
            {unreadCount > 0
              ? `有新消息 ${unreadCount} 条，点击查看`
              : '聊天区已收起，新消息不会打扰你'}
          </p>
          <button
            onClick={onExpandDnd}
            className="mt-4 px-4 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-sm font-medium hover:bg-amber-100 transition"
          >
            查看消息{unreadCount > 0 ? `（${unreadCount} 条新消息）` : ''}
          </button>
          <p className="text-[11px] text-gray-300 mt-4">提示：勿扰只静音聊天，你自己的计时器到点提醒照常</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col h-full">
      {/* 头部 */}
      <div className="p-4 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-500">💬 消息</h3>
        {dnd && dndExpanded && (
          <button
            onClick={onCollapseDnd}
            className="text-xs text-amber-600 hover:text-amber-700 font-medium transition"
            title="重新收起聊天区"
          >
            🔕 勿扰中 · 收起
          </button>
        )}
      </div>

      {/* 消息列表 */}
      <div ref={msgListRef} className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px] max-h-[400px]">
        {messages.length === 0 && (
          <p className="text-center text-gray-400 text-sm py-8">
            还没有消息，发一条打个招呼吧 👋
          </p>
        )}
        {messages.map((msg) => {
          const isMe = msg.userId === user?.id || msg.nickname === user?.nickname;
          return (
            <div
              key={msg.id}
              className={`message-enter flex ${isMe ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`max-w-[75%] ${isMe ? 'order-1' : ''}`}>
                {!isMe && (
                  <p className="text-xs text-gray-400 ml-1 mb-0.5">{msg.nickname}</p>
                )}
                <div
                  className={`px-3 py-2 rounded-2xl text-sm leading-relaxed ${
                    isMe
                      ? 'bg-primary-600 text-white rounded-br-md'
                      : 'bg-gray-100 text-gray-700 rounded-bl-md'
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
      <form onSubmit={handleSubmit} className="p-4 border-t border-gray-100">
        <div className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入消息 (仅文字)"
            maxLength={500}
            className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 outline-none transition"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            发送
          </button>
        </div>
      </form>
    </div>
  );
}
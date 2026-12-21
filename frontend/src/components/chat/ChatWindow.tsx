import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { useChat } from '../../hooks/useChat';
import { Icon } from '../Icon';
import { ActionConfirmation } from './ActionConfirmation';
import { ChatInput } from './ChatInput';
import { ChatMessage } from './ChatMessage';

const suggestedQuestions = [
  'Tôi có thể đổi trả trong bao lâu và cần đáp ứng điều kiện gì?',
  'Cửa hàng bảo hành sản phẩm như thế nào?',
  'Giao hàng thường mất bao lâu?',
];

export function ChatWindow({ chat, onClose }: { chat: ReturnType<typeof useChat>; onClose: () => void }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [inputKey, setInputKey] = useState(0);
  const { messages, busy, error, queuedMessage, pendingAction } = chat;
  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, [inputKey]);
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, queuedMessage, busy, pendingAction]);

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <section id="techstore-chat-window" className="ai-chat-window" role="dialog" aria-labelledby="techstore-chat-title" onKeyDown={closeOnEscape}>
      <header className="ai-chat-header">
        <span className="ai-chat-mark"><Icon name="spark" size={23} /></span>
        <div><h2 id="techstore-chat-title">TechStore AI</h2><p>Trợ lý tư vấn mua sắm</p></div>
        <button type="button" className="ai-chat-icon" aria-label="Chat mới" title="Chat mới" disabled={busy !== null} onClick={() => {
          chat.newChat();
          setInputKey(key => key + 1);
        }}><Icon name="plus" /></button>
        <button type="button" className="ai-chat-icon" aria-label="Đóng chat" title="Đóng chat" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="ai-chat-log" ref={listRef} role="log" aria-label="Tin nhắn trong cuộc trò chuyện" aria-live="polite">
        {!messages.length && !queuedMessage && !busy && !error && (
          <div className="ai-chat-welcome">
            <h3>Bạn cần hỗ trợ gì?</h3>
            <div>{suggestedQuestions.map(question => (
              <button type="button" key={question} onClick={() => void chat.send(question)}>{question}<Icon name="arrow" size={15} /></button>
            ))}</div>
          </div>
        )}
        {messages.map(message => <ChatMessage key={message.id} message={message} />)}
        {queuedMessage && <article className="ai-chat-message ai-chat-message-user"><p className="ai-chat-bubble ai-chat-text">{queuedMessage}</p></article>}
        {busy && <p className="ai-chat-busy" role="status"><span />{
          busy === 'history' ? 'Đang tải cuộc trò chuyện…' : busy === 'action' ? 'Đang xử lý thao tác…' : 'Đang tìm thông tin…'
        }</p>}
        {pendingAction && <ActionConfirmation action={pendingAction} busy={busy !== null} onDecision={decision => void chat.decide(decision)} />}
      </div>
      {error && (
        <div className="ai-chat-error" role="alert">
          <span>{error}</span>
          {chat.canRetry && <button type="button" disabled={busy !== null} onClick={chat.retry}>Thử lại</button>}
        </div>
      )}
      <ChatInput key={inputKey} inputRef={inputRef} disabled={busy !== null} onSend={message => void chat.send(message)} />
    </section>
  );
}

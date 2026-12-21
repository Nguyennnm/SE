import { useState, type FormEvent, type RefObject } from 'react';
import { Icon } from '../Icon';

export function ChatInput({ inputRef, disabled, onSend }: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  disabled: boolean;
  onSend: (message: string) => void;
}) {
  const [draft, setDraft] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled || !draft.trim()) return;
    onSend(draft.trim());
    setDraft('');
  }
  return (
    <form className="ai-chat-input" onSubmit={submit}>
      <textarea
        ref={inputRef} aria-label="Tin nhắn" placeholder="Nhập câu hỏi của bạn…"
        value={draft} onChange={event => setDraft(event.target.value)} rows={2} maxLength={2000}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <button type="submit" className="ai-chat-primary" disabled={disabled || !draft.trim()} aria-label="Gửi tin nhắn">
        <Icon name="arrow" size={20} />
      </button>
    </form>
  );
}

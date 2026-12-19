import { useRef, useState, useSyncExternalStore } from 'react';
import { useChat } from '../../hooks/useChat';
import { getAuthToken, getSessionUser, onSessionChange } from '../../services/session';
import { Icon } from '../Icon';
import { ChatWindow } from './ChatWindow';
import './chat.css';

interface Props {
  cartToken: string;
  onCartChange: (count: number) => void;
}

function ChatSession({ cartToken, onCartChange, authToken, storageKey }: Props & {
  authToken: string | null;
  storageKey: string | null;
}) {
  const [open, setOpen] = useState(true);
  const launcher = useRef<HTMLButtonElement>(null);
  const chat = useChat(cartToken, authToken, storageKey, onCartChange);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus());
  }

  return open ? <ChatWindow chat={chat} onClose={close} />
    : <ChatLauncher launcher={launcher} onOpen={() => setOpen(true)} />;
}

function ChatLauncher({ onOpen, launcher }: {
  onOpen: () => void;
  launcher?: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <button ref={launcher} type="button" className="ai-chat-launcher" aria-label="Mở chat TechStore AI" onClick={onOpen}>
      <Icon name="spark" size={21} />TechStore AI
    </button>
  );
}

function SessionLauncher(props: Props & { authToken: string | null; storageKey: string | null }) {
  const [started, setStarted] = useState(false);
  return started ? <ChatSession {...props} /> : <ChatLauncher onOpen={() => setStarted(true)} />;
}

export function ChatWidget(props: Props) {
  const authToken = useSyncExternalStore(onSessionChange, getAuthToken, () => null);
  const userId = authToken ? getSessionUser()?.id : undefined;
  const storageKey = authToken
    ? (userId ? 'techstore-ai:user:' + userId : null)
    : 'techstore-ai:guest:' + props.cartToken;
  return <SessionLauncher key={authToken ?? props.cartToken} {...props} authToken={authToken} storageKey={storageKey} />;
}

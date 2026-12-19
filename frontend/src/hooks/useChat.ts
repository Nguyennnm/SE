import { useCallback, useEffect, useRef, useState } from 'react';
import { getChatHistory, postChat, resolveChatAction, type ChatReply, type HistoryMessage, type PendingAction } from '../services/aiApi';
import { ApiError, errorMessage } from '../services/apiClient';
import { getAuthToken } from '../services/session';

export type ChatEntry = Omit<HistoryMessage, 'id'> & {
  id: string;
  historical?: boolean;
  reply?: ChatReply;
};

type Busy = 'history' | 'chat' | 'action';

function storedConversation(key: string | null, value?: string | null): string | null {
  if (!key) return null;
  try {
    if (value === undefined) return window.sessionStorage.getItem(key);
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // The chat can continue even when browser storage is unavailable.
  }
  return null;
}

function entry(role: ChatEntry['role'], content: string, reply?: ChatReply): ChatEntry {
  return {
    id: crypto.randomUUID(), role, content, reply,
    createdAt: new Date().toISOString(), citations: reply?.citations ?? [], web: reply?.web ?? [],
  };
}

export function useChat(
  token: string, authToken: string | null, storageKey: string | null, onCartChange: (count: number) => void,
) {
  const [conversationId, setConversationId] = useState(() => storedConversation(storageKey));
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState('');
  const [queuedMessage, setQueuedMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => {
    activeRequest.current?.abort();
    activeRequest.current = null;
  }, []);

  const run = useCallback(async (mode: Busy, task: (signal: AbortSignal) => Promise<void>) => {
    if (activeRequest.current || getAuthToken() !== authToken) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(mode);
    setError('');
    try {
      await task(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted && getAuthToken() === authToken) setError(errorMessage(err));
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setBusy(null);
      }
    }
  }, [authToken]);

  const loadHistory = useCallback(async (id: string, signal: AbortSignal) => {
    const history = await getChatHistory(token, id, signal);
    if (signal.aborted || getAuthToken() !== authToken) return;
    setMessages(history.messages.map(message => ({ ...message, id: String(message.id), historical: true })));
    setPendingAction(history.pendingAction);
  }, [authToken, token]);

  const restore = useCallback((id: string) => run('history', async signal => {
    setHistoryFailed(false);
    try {
      await loadHistory(id, signal);
    } catch (err) {
      if (signal.aborted || getAuthToken() !== authToken) return;
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
        storedConversation(storageKey, null);
        setConversationId(null);
        return;
      }
      setHistoryFailed(true);
      throw err;
    }
  }), [authToken, loadHistory, run, storageKey]);

  useEffect(() => {
    const id = storedConversation(storageKey);
    if (id) void restore(id);
  }, [restore, storageKey]);

  function send(text: string) {
    const message = text.trim();
    if (!message) return;
    return run('chat', async signal => {
      setHistoryFailed(false);
      setQueuedMessage(message);
      const reply = await postChat(token, conversationId, message, signal);
      if (signal.aborted || getAuthToken() !== authToken) return;
      setConversationId(reply.conversationId);
      storedConversation(storageKey, reply.conversationId);
      setMessages(current => [...current, entry('user', message), entry('assistant', reply.answer, reply)]);
      setQueuedMessage(null);
      setPendingAction(reply.pendingAction);
    });
  }

  function decide(decision: 'confirm' | 'cancel') {
    if (!conversationId || !pendingAction) return;
    return run('action', async signal => {
      try {
        const result = await resolveChatAction(token, conversationId, pendingAction.id, decision, signal);
        if (signal.aborted || getAuthToken() !== authToken) return;
        setMessages(current => [...current, entry('assistant', result.answer)]);
        setPendingAction(null);
        if (result.cartItemCount !== null) onCartChange(result.cartItemCount);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'AI_ACTION_UNAVAILABLE') {
          await loadHistory(conversationId, signal);
        }
        throw err;
      }
    });
  }

  function retry() {
    if (historyFailed && conversationId) void restore(conversationId);
    else if (queuedMessage) void send(queuedMessage);
  }

  function newChat() {
    if (activeRequest.current) return;
    storedConversation(storageKey, null);
    setConversationId(null);
    setMessages([]);
    setError('');
    setQueuedMessage(null);
    setPendingAction(null);
    setHistoryFailed(false);
  }

  return {
    messages, busy, error, queuedMessage, pendingAction, canRetry: historyFailed || queuedMessage !== null,
    send, retry, decide, newChat,
  };
}

import { apiClient } from './apiClient';

export interface Citation {
  id: string;
  title: string;
  url?: string;
}

export interface WebEvidence {
  informationType: string;
  answer: string;
  retrievedAt: string;
  citations: { title: string; url: string; startIndex: number; endIndex: number }[];
}

export interface ChatProduct {
  productId: number;
  variantId: number;
  sku: string;
  modelName: string;
  variantName: string;
  ramGb: number | null;
  storageGb: number | null;
  gpu: string | null;
  usage?: string | null;
  priceVnd: number | null;
  availableStock: number;
  url: string;
  sourceIds: string[];
}

export type PendingAction = (
  | { type: 'add_to_cart' | 'update_cart'; quantity: number; sku: string }
  | { type: 'remove_from_cart'; sku: string }
  | { type: 'apply_coupon'; code: string }
) & { id: string; productName?: string };

export interface ChatReply {
  conversationId: string;
  answer: string;
  intent: string;
  products: ChatProduct[];
  showProductCards?: boolean;
  comparison: ChatProduct[] | null;
  citations: Citation[];
  pendingAction: PendingAction | null;
  web: WebEvidence[];
  retrievalMode: 'internal' | 'web' | 'mixed' | 'structured' | 'none';
  fallbackReason: string | null;
}

export interface HistoryMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  web: WebEvidence[];
  createdAt: string;
}

interface ConversationHistory {
  conversationId: string;
  messages: HistoryMessage[];
  pendingAction: PendingAction | null;
}

interface ActionReply {
  conversationId: string;
  answer: string;
  cartItemCount: number | null;
}

type Envelope<T> = { success: true; data: T };

export interface ProductComparison {
  products: ChatProduct[];
  analysis: string;
  citations: Citation[];
  web: WebEvidence[];
  benchmarkUnavailable: boolean;
}

export async function compareCatalogProducts(
  input: { skus: string[]; purpose?: string; benchmarks?: boolean },
  signal: AbortSignal,
) {
  const response = await apiClient.request<Envelope<ProductComparison>>('/ai/compare', {
    method: 'POST', body: input, signal, timeoutMs: 180_000,
  });
  return response.data.data;
}
const headers = (token: string) => ({ 'X-Cart-Token': token });

export async function postChat(token: string, conversationId: string | null, message: string, signal: AbortSignal) {
  const response = await apiClient.request<Envelope<ChatReply>>('/ai/chat', {
    method: 'POST', body: { conversationId, message }, signal, headers: headers(token), timeoutMs: 180_000,
  });
  return response.data.data;
}

export async function getChatHistory(token: string, conversationId: string, signal: AbortSignal) {
  const response = await apiClient.get<Envelope<ConversationHistory>>('/ai/conversations/' + encodeURIComponent(conversationId), {
    signal, headers: headers(token),
  });
  return response.data.data;
}

export async function resolveChatAction(
  token: string, conversationId: string, actionId: string, decision: 'confirm' | 'cancel', signal: AbortSignal,
) {
  const response = await apiClient.request<Envelope<ActionReply>>('/ai/chat/actions', {
    method: 'POST', body: { conversationId, actionId, decision }, signal, headers: headers(token),
  });
  return response.data.data;
}

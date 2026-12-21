import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, query } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { AppError } from '../../../middleware/errorHandler.js';
import type { CartOwner } from '../../cart/cart.service.js';
import type { EvidenceResponse } from './chat.response.js';
import type { ConstraintState } from './intent.router.js';
import { privacySafeUserText } from './chat.privacy.js';

export type PendingAction = (
  | { type: 'add_to_cart' | 'update_cart'; quantity: number; sku: string }
  | { type: 'remove_from_cart'; sku: string }
  | { type: 'apply_coupon'; code: string }
) & { id: string; productName?: string };

interface ConversationState {
  constraints: ConstraintState | null;
  recommendedSkus: string[];
  lastShownSkus?: string[];
  selectedSku: string | null;
}

export interface HistoryMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  citations: EvidenceResponse['citations'];
  web: EvidenceResponse['web'];
  createdAt: string;
}

export interface Conversation {
  id: string;
  revision: number;
  state: ConversationState;
  summary: string;
  messages: HistoryMessage[];
  pendingAction: PendingAction | null;
}

type ConversationRow = { id: string; revision: number; state: ConversationState; summary: string; pendingAction: PendingAction | null };

const owned = 'id = $1 AND user_id IS NOT DISTINCT FROM $2::bigint AND guest_key IS NOT DISTINCT FROM $3::text';
const fields = 'id, revision, state, summary, pending_action AS "pendingAction"';
const historyWindow = Number.isSafeInteger(env.AI_MEMORY_WINDOW) ? Math.min(30, Math.max(1, env.AI_MEMORY_WINDOW)) : 10;

function ownerParameters(owner: CartOwner): [number | null, string | null] {
  if ('userId' in owner) return [owner.userId, null];
  return [null, createHash('sha256').update(owner.guestToken).digest('hex')];
}

export function conversationMissing() {
  return new AppError('Không tìm thấy cuộc trò chuyện.', 404, 'CONVERSATION_NOT_FOUND');
}

export function emptyConversation(id: string): Conversation {
  return {
    id, revision: 0, state: { constraints: null, recommendedSkus: [], selectedSku: null },
    summary: '', messages: [], pendingAction: null,
  };
}

export async function loadConversation(id: string, owner: CartOwner): Promise<Conversation> {
  const { rows: [row] } = await query<Conversation>(`
    SELECT ${fields}, history.messages
    FROM public.ai_conversations
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(message ORDER BY message.id), '[]'::jsonb) AS messages
      FROM (
        SELECT id, role, content, citations, web, created_at AS "createdAt"
        FROM public.ai_messages WHERE conversation_id = ai_conversations.id
        ORDER BY id DESC LIMIT $4
      ) message
    ) history
    WHERE ${owned}
  `, [id, ...ownerParameters(owner), historyWindow]);
  if (!row) throw conversationMissing();
  return row;
}

async function appendAssistant(client: PoolClient, id: string, response: Pick<EvidenceResponse, 'answer' | 'citations' | 'web'>) {
  await client.query(`
    INSERT INTO public.ai_messages (conversation_id, role, content, citations, web)
    VALUES ($1, 'assistant', $2, $3::jsonb, $4::jsonb)
  `, [id, response.answer, JSON.stringify(response.citations), JSON.stringify(response.web)]);
}

export async function withConversationTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function saveTurn(
  conversation: Conversation,
  owner: CartOwner,
  message: string,
  response: EvidenceResponse & { pendingAction: PendingAction | null },
  isNew: boolean,
): Promise<void> {
  const overflow = Math.max(0, conversation.messages.length + 2 - historyWindow);
  const older = conversation.messages.slice(0, overflow)
    .filter(turn => turn.role === 'user')
    .map(turn => privacySafeUserText(turn.content).replace(/\s+/g, ' ').slice(0, 140));
  const summary = [...conversation.summary.split('\n').map(privacySafeUserText), ...older].filter(Boolean).slice(-10).join('\n');
  const values = [
    conversation.id, ...ownerParameters(owner), JSON.stringify(conversation.state), summary,
    response.pendingAction ? JSON.stringify(response.pendingAction) : null,
  ];
  await withConversationTransaction(async client => {
    if (isNew) {
      await client.query(`
        INSERT INTO public.ai_conversations (id, user_id, guest_key, state, summary, pending_action, revision)
        VALUES ($1, $2, $3, $4::jsonb, $5, $6::jsonb, 1)
      `, values);
    } else {
      const result = await client.query(`
        UPDATE public.ai_conversations SET state = $4::jsonb, summary = $5,
          pending_action = $6::jsonb, revision = revision + 1, updated_at = NOW()
        WHERE ${owned} AND revision = $7
      `, [...values, conversation.revision]);
      if (!result.rowCount) {
        throw new AppError('Cuộc trò chuyện vừa được cập nhật. Hãy thử lại.', 409, 'CONVERSATION_CHANGED');
      }
    }
    await client.query("INSERT INTO public.ai_messages (conversation_id, role, content) VALUES ($1, 'user', $2)", [conversation.id, message]);
    await appendAssistant(client, conversation.id, response);
  });
}

export async function lockConversation(client: PoolClient, id: string, owner: CartOwner): Promise<ConversationRow> {
  const { rows: [row] } = await client.query<ConversationRow>(`
    SELECT ${fields} FROM public.ai_conversations WHERE ${owned} FOR UPDATE
  `, [id, ...ownerParameters(owner)]);
  if (!row) throw conversationMissing();
  return row;
}

export async function completeAction(client: PoolClient, id: string, answer: string) {
  await client.query(`
    UPDATE public.ai_conversations SET pending_action = NULL, revision = revision + 1, updated_at = NOW() WHERE id = $1
  `, [id]);
  await appendAssistant(client, id, { answer, citations: [], web: [] });
}

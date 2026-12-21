import { env } from '../../../config/env.js';
import { AppError } from '../../../middleware/errorHandler.js';
import type { CartOwner } from '../../cart/cart.service.js';
import { executeConfirmedCartAction } from './cart.tools.js';
import { completeAction, lockConversation, withConversationTransaction } from './conversation.memory.js';

type Decision = 'confirm' | 'cancel';
interface ActionResult { conversationId: string; answer: string; cartItemCount: number | null }

export function confirmAction(input: { conversationId: string; actionId: string; decision: Decision }, owner: CartOwner) {
  return withConversationTransaction(async client => {
    const { conversationId, actionId, decision } = input;
    const { pendingAction } = await lockConversation(client, conversationId, owner);
    const { rows: [receipt] } = await client.query<{ decision: Decision; result: ActionResult }>(
      'SELECT decision, result FROM public.ai_action_receipts WHERE conversation_id = $1 AND action_id = $2',
      [conversationId, actionId],
    );
    if (receipt?.decision === decision) return receipt.result;
    if (receipt || pendingAction?.id !== actionId) {
      throw new AppError('Thao tác này đã được xử lý hoặc thay thế.', 409, 'AI_ACTION_UNAVAILABLE');
    }
    if (decision === 'confirm' && !env.AI_AGENT_ENABLED) {
      throw new AppError('Tính năng cập nhật giỏ qua trợ lý đang tắt.', 503, 'AI_AGENT_DISABLED');
    }
    const outcome = decision === 'confirm'
      ? await executeConfirmedCartAction(owner, pendingAction, client)
      : { answer: 'Đã hủy thao tác.', cartItemCount: null };
    const result: ActionResult = { conversationId, ...outcome };

    await client.query(
      'INSERT INTO public.ai_action_receipts (conversation_id, action_id, decision, result) VALUES ($1,$2,$3,$4::jsonb)',
      [conversationId, actionId, decision, JSON.stringify(result)],
    );
    await completeAction(client, conversationId, result.answer);
    return result;
  });
}

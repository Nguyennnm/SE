import type { CartOwner } from '../cart/cart.service.js';
import { confirmAction } from './agent/action-confirmation.service.js';
import { handleChat } from './agent/orchestrator.js';
import { loadConversation } from './agent/conversation.memory.js';
import type { validateChat } from './ai.validation.js';

export const aiService = {
  chat(input: ReturnType<typeof validateChat>, owner: CartOwner) {
    return handleChat(input.message, owner, input.conversationId ?? undefined);
  },

  async history(id: string, owner: CartOwner) {
    const conversation = await loadConversation(id, owner);
    return { conversationId: id, messages: conversation.messages, pendingAction: conversation.pendingAction };
  },

  act: confirmAction,
};

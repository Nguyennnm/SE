import { env } from '../../../config/env.js';

interface ChatModel {
  provider: 'gemini' | 'xkiro';
  id: string;
}

export function chatModels(): ChatModel[] {
  const provider = env.AI_CHAT_PROVIDER;
  if (provider !== 'gemini' && provider !== 'xkiro') throw new Error('AI_CHAT_PROVIDER must be gemini or xkiro');
  const primary: ChatModel = { provider, id: env.AI_CHAT_MODEL };
  const fallback = env.AI_CHAT_FALLBACK_MODEL;
  return fallback && (provider !== 'gemini' || fallback !== primary.id)
    ? [primary, { provider: 'gemini', id: fallback }]
    : [primary];
}

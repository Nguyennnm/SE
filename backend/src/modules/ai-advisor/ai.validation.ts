import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';

const conversationId = z.uuid();
const chatSchema = z.strictObject({
  conversationId: conversationId.nullable().optional(),
  message: z.string().trim().min(1).max(env.AI_MAX_MESSAGE_LENGTH || 2000),
});
const actionSchema = z.strictObject({
  conversationId,
  actionId: z.uuid(),
  decision: z.enum(['confirm', 'cancel']),
});

function validate<T extends z.ZodType>(schema: T, value: unknown, message: string): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(message, 400, 'INVALID_AI_REQUEST');
  return result.data;
}

export const validateChat = (body: unknown) =>
  validate(chatSchema, body, 'Tin nhắn trống, quá dài hoặc mã cuộc trò chuyện không hợp lệ.');

export const validateAction = (body: unknown) =>
  validate(actionSchema, body, 'Yêu cầu xác nhận thao tác không hợp lệ.');

export const validateConversationId = (id: unknown) =>
  validate(conversationId, id, 'Mã cuộc trò chuyện không hợp lệ.');

import type { Request, RequestHandler } from 'express';
import { successResponse } from '../../shared/response.js';
import { validateCartToken } from '../cart/cart.validation.js';
import type { CartOwner } from '../cart/cart.service.js';
import { aiService } from './ai.service.js';
import { validateAction, validateChat, validateConversationId } from './ai.validation.js';
import { compareProducts, comparisonInput } from './agent/comparison.tools.js';
import { AppError } from '../../middleware/errorHandler.js';

function chatOwner(req: Request): CartOwner {
  return req.auth ? { userId: req.auth.id } : { guestToken: validateCartToken(req.header('x-cart-token')) };
}

const chat: RequestHandler = async (req, res) => {
  res.json(successResponse(await aiService.chat(validateChat(req.body), chatOwner(req))));
};

const history: RequestHandler = async (req, res) => {
  res.json(successResponse(await aiService.history(validateConversationId(req.params.id), chatOwner(req))));
};

const act: RequestHandler = async (req, res) => {
  res.json(successResponse(await aiService.act(validateAction(req.body), chatOwner(req))));
};

const compare: RequestHandler = async (req, res) => {
  const input = comparisonInput.safeParse(req.body);
  if (!input.success) throw new AppError('Hãy chọn hai SKU để so sánh.', 400, 'INVALID_AI_COMPARISON');
  res.json(successResponse(await compareProducts(input.data)));
};

export const aiController = { chat, history, act, compare };

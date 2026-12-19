import { randomUUID } from 'node:crypto';
import { env } from '../../../config/env.js';
import { AppError } from '../../../middleware/errorHandler.js';
import type { CartOwner } from '../../cart/cart.service.js';
import { query } from '../../../config/database.js';
import { structuredSearch } from '../retrieval/structured.retriever.js';
import { extractIntent, mergeConstraints, type ConstraintState, type Intent } from './intent.router.js';
import type { EvidenceResponse, ProductCard } from './chat.response.js';
import { cartIntents, runCartTool } from './cart.tools.js';
import { runCatalogTool, runComparisonTool } from './catalog.tools.js';
import { catalogText } from './catalog.constraints.js';
import {
  emptyConversation, loadConversation, saveTurn, type Conversation, type PendingAction,
} from './conversation.memory.js';

export interface ChatResponse extends EvidenceResponse {
  conversationId: string;
  intent: Intent['intent'];
  comparison: ProductCard[] | null;
  pendingAction: PendingAction | null;
}

async function cheaperThanCurrentReference(constraints: ConstraintState, conversation: Conversation): Promise<ConstraintState | null> {
  const { selectedSku, recommendedSkus } = conversation.state;
  const references = selectedSku ? [selectedSku] : recommendedSkus;
  if (!references.length) return null;
  const { rows } = await query<{ id: number }>('SELECT id FROM public.product_variants WHERE sku = ANY($1::text[])', [references]);
  const { variants } = await structuredSearch({ inStock: false }, rows.map(row => row.id));
  const prices = variants.flatMap(row => row.selling_price_vnd === null ? [] : [row.selling_price_vnd]);
  if (!prices.length) return null;
  const referencePrice = Math.min(...prices);
  if (constraints.maxPrice !== null && constraints.maxPrice < referencePrice) return constraints;
  return { ...constraints, maxPrice: referencePrice, priceExclusive: true };
}

export async function handleChat(message: string, owner: CartOwner, conversationId?: string): Promise<ChatResponse> {
  if (!env.AI_ENABLED) throw new AppError('Trợ lý AI chưa được bật.', 503, 'AI_DISABLED');
  const text = message.trim();
  if (!text || text.length > (env.AI_MAX_MESSAGE_LENGTH || 2000)) {
    throw new AppError('Tin nhắn trống hoặc vượt giới hạn độ dài.', 400, 'INVALID_AI_REQUEST');
  }
  const isNew = conversationId === undefined;
  const conversation = isNew ? emptyConversation(randomUUID()) : await loadConversation(conversationId, owner);
  const draftIntent = await extractIntent(text, {
    constraints: conversation.state.constraints,
    verifiedSkus: conversation.state.recommendedSkus,
    selectedSku: conversation.state.selectedSku,
    summary: conversation.summary,
    recentMessages: conversation.messages.map(({ role, content }) => ({ role, content })),
  });
  const cheaper = /\b(?:co|con|tim|goi y|chon|muon|can)\b.{0,40}\bre hon\b/.test(catalogText(text))
    && (draftIntent.intent === 'recommendation' || draftIntent.usePreviousContext);
  const intent: Intent = cheaper
    ? { ...draftIntent, intent: 'recommendation', usePreviousContext: true, referencedSkus: [], referencedModels: [] }
    : draftIntent;
  let response: ChatResponse = {
    conversationId: conversation.id, intent: intent.intent, answer: '', products: [],
    comparison: null, pendingAction: null, citations: [], web: [], evidence: [], retrievalMode: 'none', fallbackReason: null,
  };
  if (intent.intent === 'greeting' || intent.intent === 'out_of_scope') {
    response.answer = 'Mình có thể tư vấn thiết bị, tra thông số, so sánh các phiên bản và hỗ trợ giỏ hàng.';
  } else if (cartIntents.has(intent.intent)) {
    response = { ...response, ...await runCartTool(intent.intent, text, owner) };
  } else {
    let constraints: ConstraintState | null = mergeConstraints(conversation.state.constraints, intent);
    if (cheaper) constraints = await cheaperThanCurrentReference(constraints, conversation);
    if (!constraints) {
      response.answer = 'Bạn cho mình tên sản phẩm, SKU hoặc ngân sách để tìm mẫu rẻ hơn nhé.';
    } else {
      if (intent.intent === 'comparison') {
        const comparison = await runComparisonTool(text, intent, constraints, conversation.state.recommendedSkus);
        if (comparison) {
          response = {
            ...response, answer: comparison.analysis + (comparison.benchmarkUnavailable ? '\nChưa có nguồn benchmark phù hợp.' : ''),
            products: comparison.products, comparison: comparison.products, citations: comparison.citations,
            web: comparison.web, retrievalMode: comparison.web.length ? 'mixed' : 'structured',
          };
        } else {
          response.answer = 'Bạn chọn đúng hai phiên bản hoặc gửi hai mã SKU để mình so sánh.';
        }
      } else {
        response = {
          ...response,
          ...await runCatalogTool(text, intent, constraints, conversation.state.recommendedSkus),
        };
      }
      const selected = intent.referencedSkus.length === 1
        ? response.products.find(product => product.sku.toLowerCase() === intent.referencedSkus[0].toLowerCase())
        : intent.intent === 'product_detail' && response.products.length === 1 ? response.products[0] : undefined;
      const previous = conversation.state;
      conversation.state = {
        constraints,
        recommendedSkus: intent.intent === 'recommendation' && response.products.length
          ? response.products.map(product => product.sku)
          : [...new Set([...response.products.map(product => product.sku), ...(intent.usePreviousContext ? previous.recommendedSkus : [])])].slice(0, 10),
        selectedSku: selected?.sku ?? (intent.usePreviousContext && intent.intent !== 'recommendation' ? previous.selectedSku : null),
      };
    }
  }
  await saveTurn(conversation, owner, text, response, isNew);
  return response;
}

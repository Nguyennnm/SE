import { randomUUID } from 'node:crypto';
import { env } from '../../../config/env.js';
import { AppError } from '../../../middleware/errorHandler.js';
import type { CartOwner } from '../../cart/cart.service.js';
import { structuredSearch } from '../retrieval/structured.retriever.js';
import { extractIntent, mergeConstraints, type ConstraintState, type Intent } from './intent.router.js';
import type { EvidenceResponse, ProductCard } from './chat.response.js';
import { cartIntents, runCartTool } from './cart.tools.js';
import { runCatalogTool, runComparisonTool } from './catalog.tools.js';
import { catalogPriceBounds, loadCatalogCategories, resolveCategoryCode } from './catalog.constraints.js';
import { formatPolicyExcerpt, isPolicyOnlyQuestion, loadPolicy, missingPolicyAnswer } from './chat.evidence.js';
import { asksToClarifyPrivacy, privacyReply, privacySafeUserText, privateRequestPlaceholder, redactChatIdentifiers } from './chat.privacy.js';
import { quotesCurrentMessage, resolveProductReference, type ConversationProduct } from './conversation-products.js';
import {
  emptyConversation, loadConversation, saveTurn, type PendingAction,
} from './conversation.memory.js';

export interface ChatResponse extends EvidenceResponse {
  conversationId: string;
  intent: Intent['intent'];
  comparison: ProductCard[] | null;
  pendingAction: PendingAction | null;
}

function emptyResponse(conversationId: string, intent: Intent['intent']): ChatResponse {
  return {
    conversationId, intent, answer: '', products: [],
    comparison: null, pendingAction: null, citations: [], web: [], evidence: [], retrievalMode: 'none', fallbackReason: null,
  };
}

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

async function resolveRelativePrice(
  comparison: NonNullable<Intent['priceComparison']>,
  message: string,
  context: { lastShownSkus: readonly string[]; recentProducts: readonly ConversationProduct[] },
  constraints: ConstraintState,
) {
  const targetSku = comparison.target && quotesCurrentMessage(message, comparison.request)
    ? await resolveProductReference(comparison.target, message, context)
    : null;
  if (!targetSku) {
    return { answer: 'Bạn muốn tìm mẫu rẻ hơn mẫu nào? Bạn có thể nói tên máy hoặc số thứ tự trong danh sách.' } as const;
  }
  const { variants: [target] } = await structuredSearch({ inStock: false, skus: [targetSku.toUpperCase()] });
  if (!target || target.selling_price_vnd == null) {
    return { answer: 'Mình chưa có giá hiện tại của mẫu đó để làm mốc. Bạn muốn chọn mẫu khác hay nhập ngân sách?' } as const;
  }
  const { maxPrice = Infinity } = catalogPriceBounds(constraints);
  return {
    constraints: maxPrice < target.selling_price_vnd
      ? constraints
      : { ...constraints, maxPrice: target.selling_price_vnd, priceExclusive: true },
    targetName: target.variant_name || target.model_name,
    targetPrice: target.selling_price_vnd,
  };
}

export async function handleChat(message: string, owner: CartOwner, conversationId?: string): Promise<ChatResponse> {
  if (!env.AI_ENABLED) throw new AppError('Trợ lý AI chưa được bật.', 503, 'AI_DISABLED');
  const originalText = message.trim();
  if (!originalText || originalText.length > (env.AI_MAX_MESSAGE_LENGTH || 2000)) {
    throw new AppError('Tin nhắn trống hoặc vượt giới hạn độ dài.', 400, 'INVALID_AI_REQUEST');
  }
  const isNew = conversationId === undefined;
  const conversation = isNew ? emptyConversation(randomUUID()) : await loadConversation(conversationId, owner);
  const lastTurn = conversation.messages.at(-1);
  const privateReply = privacyReply(originalText, lastTurn?.role === 'assistant' && asksToClarifyPrivacy(lastTurn.content));
  if (privateReply) {
    const response = { ...emptyResponse(conversation.id, 'out_of_scope'), answer: privateReply };
    await saveTurn(conversation, owner, privateRequestPlaceholder, response, isNew);
    return response;
  }
  const text = redactChatIdentifiers(originalText);
  if (isPolicyOnlyQuestion(text)) {
    const response = emptyResponse(conversation.id, 'store_policy');
    const policy = await loadPolicy(text);
    if (policy?.content.trim()) {
      const { answer, citation } = formatPolicyExcerpt(policy);
      response.answer = answer;
      response.citations = [citation];
      response.evidence = [{ informationType: 'store_policy', route: 'internal' }];
      response.retrievalMode = 'internal';
    } else {
      response.answer = missingPolicyAnswer;
      response.evidence = [{ informationType: 'store_policy', route: 'insufficient' }];
      response.fallbackReason = 'insufficient_evidence';
    }
    await saveTurn(conversation, owner, text, response, isNew);
    return response;
  }
  const catalogCategories = await loadCatalogCategories();
  const savedConstraints = conversation.state.constraints;
  const constraintsForChat = savedConstraints && {
    ...savedConstraints,
    category: savedConstraints.category && resolveCategoryCode(savedConstraints.category, catalogCategories),
    purpose: savedConstraints.purpose && redactChatIdentifiers(savedConstraints.purpose),
    gpu: savedConstraints.gpu && redactChatIdentifiers(savedConstraints.gpu),
    brands: savedConstraints.brands.map(redactChatIdentifiers),
  };
  const { recommendedSkus, selectedSku } = conversation.state;
  const lastShownSkus = conversation.state.lastShownSkus ?? recommendedSkus;
  const knownSkus = [...new Set([...lastShownSkus, ...recommendedSkus, ...(selectedSku ? [selectedSku] : [])])];
  const { variants: recentVariants } = await structuredSearch({ inStock: false, skus: knownSkus.map(sku => sku.toUpperCase()) });
  const namesBySku = new Map(recentVariants.map(variant => [variant.sku.toUpperCase(), variant]));
  const catalogContext = (skus: readonly string[]) => skus.flatMap(sku => {
    const row = namesBySku.get(sku.toUpperCase());
    return row ? [{ sku: row.sku, modelName: row.model_name, variantName: row.variant_name, priceVnd: row.selling_price_vnd }] : [];
  });
  const recentProducts = catalogContext(knownSkus);
  const { intent: draftIntent, categoryNeedsClarification } = await extractIntent(text, {
    constraints: constraintsForChat,
    verifiedSkus: knownSkus,
    lastShownSkus,
    recommendedSkus,
    recentProducts,
    selectedSku,
    summary: conversation.summary.split('\n').map(privacySafeUserText).join('\n'),
    recentMessages: conversation.messages.map(({ role, content }) => ({
      role, content: role === 'user' ? privacySafeUserText(content) : redactChatIdentifiers(content),
    })),
  }, catalogCategories);
  const relativePrice = draftIntent.intent === 'recommendation' ? draftIntent.priceComparison : null;
  const intent: Intent = relativePrice
    ? { ...draftIntent, referencedSkus: [], referencedModels: [] }
    : draftIntent;
  let response = emptyResponse(conversation.id, intent.intent);
  if (intent.intent === 'greeting' || intent.intent === 'out_of_scope') {
    response.answer = 'Mình có thể tư vấn thiết bị, tra thông số, so sánh các phiên bản và hỗ trợ giỏ hàng.';
  } else if (cartIntents.has(intent.intent)) {
    response = {
      ...response,
      ...await runCartTool(intent.intent, text, owner, {
        lastShownSkus, recentProducts, selectedSku,
      }),
    };
  } else {
    const statedConstraints = mergeConstraints(constraintsForChat, intent);
    const missingSavedCategory = intent.intent === 'recommendation' && intent.usePreviousContext && !intent.startsNewSearch
      && intent.category === null && savedConstraints?.category && !constraintsForChat?.category
      && !intent.clearConstraints.includes('category');
    if (categoryNeedsClarification || missingSavedCategory) {
      conversation.state.constraints = { ...statedConstraints, category: null };
      const names = catalogCategories.map(({ name }) => name).join(', ');
      response.answer = names
        ? `Bạn muốn tìm loại sản phẩm nào trong các danh mục của cửa hàng (${names})?`
        : 'Bạn có thể cho mình biết loại sản phẩm hoặc tên mẫu bạn muốn tìm không?';
      await saveTurn(conversation, owner, text, response, isNew);
      return response;
    }
    let constraints = statedConstraints;
    let priceReference: string | undefined;
    if (relativePrice) {
      const price = await resolveRelativePrice(relativePrice, text, { lastShownSkus, recentProducts }, constraints);
      if ('answer' in price && price.answer) {
        response.answer = price.answer;
        await saveTurn(conversation, owner, text, response, isNew);
        return response;
      }
      if ('constraints' in price) {
        constraints = price.constraints;
        priceReference = 'Mốc so sánh là **' + price.targetName + '**, giá hiện tại **' + currency.format(price.targetPrice) + '**.';
      }
    }
    const { minPrice = 0, maxPrice = Infinity } = catalogPriceBounds(constraints);
    if (intent.intent !== 'comparison' && minPrice > maxPrice) {
      response.answer = 'Khoảng giá hiện tại không có mức giá hợp lệ. Bạn muốn tìm từ bao nhiêu đến bao nhiêu?';
      await saveTurn(conversation, owner, text, response, isNew);
      return response;
    }
    if (intent.intent === 'comparison') {
      const comparison = await runComparisonTool(text, intent, constraints, knownSkus);
      if (comparison) {
        response = {
          ...response, answer: comparison.analysis + (comparison.benchmarkUnavailable ? '\nChưa có nguồn benchmark phù hợp.' : ''),
          products: comparison.products, comparison: comparison.products, citations: comparison.citations,
          web: comparison.web, retrievalMode: comparison.web.length ? 'mixed' : 'structured',
        };
      } else {
        response.answer = 'Bạn muốn so sánh những mẫu nào? Bạn có thể nói tên máy hoặc chỉ ra các mẫu trong danh sách mình vừa gợi ý.';
      }
    } else {
      response = {
        ...response,
        ...await runCatalogTool(text, intent, constraints, knownSkus),
      };
      if (priceReference) response.answer = priceReference + '\n\n' + response.answer;
    }
    const selected = intent.referencedSkus.length === 1
      ? response.products.find(product => product.sku.toLowerCase() === intent.referencedSkus[0].toLowerCase())
      : intent.intent === 'product_detail' && response.products.length === 1 ? response.products[0] : undefined;
    const previous = conversation.state;
    conversation.state = {
      constraints: statedConstraints,
      lastShownSkus: response.products.length ? response.products.map(product => product.sku) : lastShownSkus,
      recommendedSkus: intent.intent === 'comparison' && intent.usePreviousContext && previous.recommendedSkus.length
        ? previous.recommendedSkus
        : intent.intent === 'recommendation' && response.products.length
          ? response.products.map(product => product.sku)
          : [...new Set([
            ...response.products.map(product => product.sku),
            ...(intent.usePreviousContext ? previous.recommendedSkus : []),
          ])].slice(0, 10),
      selectedSku: selected?.sku ?? (intent.usePreviousContext && intent.intent !== 'recommendation' ? previous.selectedSku : null),
    };
  }
  await saveTurn(conversation, owner, text, response, isNew);
  return response;
}

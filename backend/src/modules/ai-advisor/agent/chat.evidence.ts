import { query } from '../../../config/database.js';
import { promotionService } from '../../promotions/promotion.service.js';
import type { WebTechnicalAnswer } from '../providers/web-search.provider.js';
import { isTechnicalInformationType, resolveEvidenceParts, type EvidencePart, type InformationType } from '../retrieval/evidence-gate.js';
import type { StructuredVariant } from '../retrieval/structured.retriever.js';
import { catalogText } from './catalog.constraints.js';
import type { Intent } from './intent.router.js';
import { isPrivacyPolicyQuestion } from './chat.privacy.js';

const technicalTerms = /\b(?:rtx|gtx|radeon rx)\s?\d{4}(?:\s+(?:ti super|ti|super|xtx|xt))?\b|\b(?:apple m[1-9](?: pro| max| ultra)?|core ultra [3579]|ryzen [3579]|snapdragon|nvidia|geforce|radeon|intel arc|cuda|cudnn|pytorch|tensorflow|rocm|directml|vulkan|metal|windows|linux|macos|android|ipados|ios|oled|amoled|hdr|displayport|thunderbolt|usb c|ram|ddr[345]|ssd|nvme|hdmi|wi fi [67]|bluetooth|refresh rate|gpu|cpu|battery|camera|laptop)\b/gi;
const policyTopics = [
  [/\b(?:bao hanh|sua chua bao hanh)\b/, 'bảo hành'],
  [/\b(?:doi tra|tra hang|doi hang|hoan tra|hoan tien|doi moi)\b/, 'đổi trả'],
  [/\b(?:giao hang|van chuyen|phi ship)\b/, 'giao hàng'],
  [/\b(?:bao mat|du lieu ca nhan|thong tin ca nhan)\b/, 'bảo mật'],
  [/\b(?:thanh toan|cod)\b/, 'thanh toán'],
  [/\b(?:khieu nai|phan anh)\b/, 'khiếu nại'],
] as const;
const technicalQuestion = /\b(?:chay duoc|co chay|tuong thich|thong so|hieu nang|benchmark|fps|ho tro (?:cuda|rocm|vulkan|pytorch|tensorflow|hdr|hdmi|usb c|thunderbolt)|(?:ram|ssd|cpu|gpu) bao nhieu|(?:cuda|ram|ssd|cpu|gpu) la gi)\b/;
const policyQuestion = /\b(?:chinh sach|quy dinh|dieu kien|thoi han|thoi gian|bao lau|bao nhieu (?:ngay|thang|tien)|bao gio|khi nao|(?:nhu )?the nao|la gi|mien phi|(?:co|duoc) (?:bao hanh|doi tra|tra hang|doi hang|giao hang|thanh toan)|(?:phuong thuc|hinh thuc) thanh toan)\b/;

export type CatalogFact = 'ram' | 'storage' | 'gpu' | 'price' | 'stock';

interface PolicyExcerpt {
  id: number;
  title: string;
  content: string;
}

function hasStorePolicyTopic(text: string): boolean {
  return /\bchinh sach\b/.test(text) || policyTopics.some(([pattern]) => pattern.test(text));
}

function asksStorePolicy(text: string): boolean {
  const topic = policyTopics.find(([pattern]) => pattern.test(text));
  const startsCartCommand = /^(?:ap dung|dung ma|them|xoa|sua)\b/.test(text);
  if (startsCartCommand) return false;
  return isPrivacyPolicyQuestion(text) || /\bchinh sach\b/.test(text)
    || Boolean(topic && (policyQuestion.test(text) || text === catalogText(topic[1])));
}

function separateTechnicalQuestion(message: string): string {
  return message.split(/[?!;\n]|\s+(?:và|với lại|còn)\s+/iu).filter(clause => {
    const text = catalogText(clause);
    return !hasStorePolicyTopic(text) && technicalQuestion.test(text) && (text.match(technicalTerms)?.some(term => term !== 'laptop') ?? false);
  }).join(' ');
}

export function isPolicyOnlyQuestion(message: string): boolean {
  const text = catalogText(message);
  return asksStorePolicy(text) && !separateTechnicalQuestion(message);
}

export const missingPolicyAnswer = 'Mình chưa có thông tin đã xác nhận về chính sách này của TechStore.';

export function formatPolicyExcerpt(policy: PolicyExcerpt) {
  return {
    answer: '### ' + policy.title.replace(/\s+/g, ' ').trim() + '\n\n' + policy.content.trim().slice(0, 1200),
    citation: { id: 'policy:' + policy.id, title: policy.title },
  };
}

export function requestedCatalogFacts(message: string): CatalogFact[] {
  const text = catalogText(message);
  const facts: CatalogFact[] = [];
  if (/\b(?:ram|ddr[345])\b/.test(text)) facts.push('ram');
  if (/\b(?:o cung|luu tru|ssd|bo nho trong|dung luong)\b/.test(text)) facts.push('storage');
  if (/\b(?:gpu|card do hoa|rtx|gtx|radeon)\b/.test(text)) facts.push('gpu');
  if (/\b(?:gia ban|bao nhieu tien|gia bao nhieu|gia cua|gia hien tai|gia\b.{0,45}\bbao nhieu)\b/.test(text)) facts.push('price');
  if (/\b(?:ton kho|con hang|het hang|co san)\b/.test(text)) facts.push('stock');
  return facts;
}

function verifiedTechnicalQuestion(intent: Intent, message: string): string | undefined {
  const question = intent.technicalQuestion?.trim();
  if (!question) return intent.intent === 'technical_question' ? message : undefined;
  const normalizedQuestion = catalogText(question);
  const normalizedMessage = catalogText(message);
  if (!normalizedQuestion || !(' ' + normalizedMessage + ' ').includes(' ' + normalizedQuestion + ' ')) return undefined;
  if (intent.intent === 'recommendation' && normalizedQuestion === normalizedMessage) return undefined;
  return question;
}

export function requestedInformation(intent: Intent, message: string): InformationType[] {
  const types = new Set(intent.informationTypes);
  const text = catalogText(message);
  const facts = requestedCatalogFacts(message);
  if (facts.includes('price')) types.add('store_price');
  if (facts.includes('stock')) types.add('store_stock');
  if (/\b(?:khuyen mai|giam gia|ma giam gia|voucher|coupon)\b/.test(text)) types.add('store_promotion');
  if (intent.intent === 'store_policy' || asksStorePolicy(text)) types.add('store_policy');
  if (intent.intent === 'technical_question' && !types.size) types.add('technical_knowledge');
  if (intent.intent === 'recommendation' && !verifiedTechnicalQuestion(intent, message)) {
    for (const type of types) if (isTechnicalInformationType(type)) types.delete(type);
  }
  return [...types];
}

function publicTechnicalQuery(type: InformationType, message: string, intent: Intent, variants: StructuredVariant[]): string | undefined {
  const text = catalogText(message);
  const terms = new Set(text.match(technicalTerms) ?? []);
  // Retain router terms only when they were present in the actual request.
  const routedTerms = catalogText(intent.technicalQuery ?? '').match(technicalTerms) ?? [];
  const topics = routedTerms.filter(term => terms.has(term));
  const subject = [...new Set([...topics, ...terms])].filter(term => term !== 'laptop').slice(0, 12);
  if (!subject.length) return undefined;

  // Only extract public hardware identifiers from verified product data.
  for (const variant of variants.slice(0, 3)) {
    const hardware = catalogText(variant.gpu ?? '').match(/\b(?:rtx|gtx|radeon rx)\s?\d{4}(?:\s+(?:ti super|ti|super|xtx|xt))?\b/gi) ?? [];
    subject.push(...hardware.map(model => model + ' laptop GPU'));
  }
  const task = type === 'software_compatibility' ? 'official hardware software compatibility requirements' : 'official technical documentation';
  return [...new Set(subject), task].join(' ');
}

export async function loadPolicy(message: string): Promise<PolicyExcerpt | undefined> {
  const normalized = catalogText(message);
  const topic = isPrivacyPolicyQuestion(normalized) ? 'bảo mật' : policyTopics.find(([pattern]) => pattern.test(normalized))?.[1];
  if (!topic) return undefined;
  const { rows } = await query<PolicyExcerpt>(`
    WITH q AS (SELECT phraseto_tsquery('pg_catalog.simple'::regconfig, $1) AS tsq)
    SELECT d.id, d.title, d.content
    FROM public.rag_documents d
    JOIN public.rag_sources s ON s.id = d.source_id
    CROSS JOIN q
    WHERE s.source_type IN ('policy','faq') AND s.is_active AND d.fts @@ q.tsq
    ORDER BY (s.source_type = 'policy') DESC,
      (to_tsvector('pg_catalog.simple'::regconfig, d.title) @@ q.tsq) DESC,
      ts_rank_cd(d.fts, q.tsq) DESC, d.updated_at DESC, d.id
    LIMIT 1
  `, [topic]);
  return rows[0];
}

export async function answerEvidence(
  types: InformationType[],
  intent: Intent,
  message: string,
  variants: StructuredVariant[],
  hasProductReference: boolean,
) {
  const [policy, promotions] = await Promise.all([
    types.includes('store_policy') ? loadPolicy(message) : undefined,
    types.includes('store_promotion') && !hasProductReference ? promotionService.listActive() : [],
  ]);

  const question = verifiedTechnicalQuestion(intent, message);
  const specifications = requestedCatalogFacts(question ?? intent.technicalQuery ?? message)
    .filter(fact => fact !== 'price' && fact !== 'stock');
  const technicalText = catalogText(question ?? intent.technicalQuery ?? message);
  const publicQuestion = types.includes('store_policy') ? separateTechnicalQuestion(question ?? '') : question;
  // Coverage is granted only for supported catalog fields on the named SKU.
  const specificQuestion = !/\b(?:cpu|chip|man hinh|oled|pin|camera|hz|cong|hdmi|usb|trong luong|kich thuoc|windows|linux|android)\b/.test(technicalText);
  const part = (informationType: InformationType): EvidencePart => {
    let sufficient = false;
    const liveProduct = hasProductReference && variants.length > 0;
    if (informationType === 'store_price') sufficient = variants.length > 0 && variants.every(row => row.selling_price_vnd != null);
    if (informationType === 'store_stock') sufficient = variants.length > 0;
    if (informationType === 'store_policy') sufficient = Boolean(policy?.content.trim());
    if (informationType === 'store_promotion') sufficient = promotions.length > 0;
    if (informationType === 'technical_specification') {
      sufficient = (liveProduct || (intent.intent === 'recommendation' && variants.length > 0))
        && specificQuestion && specifications.length > 0 && variants.every(row => specifications.every(fact => {
        if (fact === 'ram') return row.ram_gb !== null;
        if (fact === 'storage') return row.storage_gb !== null;
        return Boolean(row.gpu);
      }));
    }

    const assessment = {
      hasRelevantEvidence: sufficient,
      hasRequiredFields: sufficient,
      hasAuthoritativeEvidence: sufficient,
      requiresFreshExternalInfo: intent.requiresFreshExternalInfo,
    };
    switch (informationType) {
      case 'technical_specification':
      case 'technical_knowledge':
      case 'software_compatibility':
      case 'external_product':
        return {
          ...assessment, informationType,
          technicalQuery: publicQuestion
            ? publicTechnicalQuery(informationType, publicQuestion, intent, hasProductReference ? variants : [])
            : undefined,
        };
      default:
        return { ...assessment, informationType };
    }
  };

  const routes = await resolveEvidenceParts(types.map(part));
  const web: Array<WebTechnicalAnswer & { informationType: InformationType }> = [];
  for (const route of routes) {
    // Each web block keeps exactly the original text and its own offsets.
    if (route.route === 'web') web.push({ informationType: route.informationType, ...route.evidence });
  }
  return { routes, web, policy, promotions };
}

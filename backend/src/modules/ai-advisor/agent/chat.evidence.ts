import { query } from '../../../config/database.js';
import { promotionService } from '../../promotions/promotion.service.js';
import type { WebTechnicalAnswer } from '../providers/web-search.provider.js';
import { resolveEvidenceParts, type EvidencePart, type InformationType } from '../retrieval/evidence-gate.js';
import type { StructuredVariant } from '../retrieval/structured.retriever.js';
import { catalogText } from './catalog.constraints.js';
import type { Intent } from './intent.router.js';

const technicalTerms = /\b(?:rtx|gtx|radeon rx)\s?\d{4}(?:\s+(?:ti super|ti|super|xtx|xt))?\b|\b(?:apple m[1-9](?: pro| max| ultra)?|core ultra [3579]|ryzen [3579]|snapdragon|nvidia|geforce|radeon|intel arc|cuda|cudnn|pytorch|tensorflow|rocm|directml|vulkan|metal|windows|linux|macos|android|ipados|ios|oled|amoled|hdr|displayport|thunderbolt|usb c|ram|ddr[345]|ssd|nvme|hdmi|wi fi [67]|bluetooth|refresh rate|gpu|cpu|battery|camera|laptop)\b/gi;

export type CatalogFact = 'ram' | 'storage' | 'gpu' | 'price' | 'stock';

interface PolicyExcerpt {
  id: number;
  title: string;
  content: string;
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

export function requestedInformation(intent: Intent, message: string): InformationType[] {
  const types = new Set(intent.informationTypes);
  const text = catalogText(message);
  const facts = requestedCatalogFacts(message);
  if (facts.includes('price')) types.add('store_price');
  if (facts.includes('stock')) types.add('store_stock');
  if (/\b(?:khuyen mai|giam gia|ma giam gia|voucher|coupon)\b/.test(text)) types.add('store_promotion');
  if (intent.intent === 'store_policy' || /\b(?:bao hanh|doi tra|chinh sach|phi giao hang)\b/.test(text)) types.add('store_policy');
  if (intent.intent === 'technical_question' && !types.size) types.add('technical_knowledge');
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

async function loadPolicy(message: string): Promise<PolicyExcerpt | undefined> {
  const normalized = catalogText(message);
  const topic = [
    ['bao hanh', 'bảo hành'], ['doi tra', 'đổi trả'], ['giao hang', 'giao hàng'],
    ['bao mat', 'bảo mật'], ['thanh toan', 'thanh toán'],
  ].find(([phrase]) => normalized.includes(phrase))?.[1];
  if (!topic) return undefined;
  const { rows } = await query<PolicyExcerpt>(`
    WITH q AS (SELECT phraseto_tsquery('pg_catalog.simple'::regconfig, $1) AS tsq)
    SELECT d.id, d.title, d.content
    FROM public.rag_documents d
    JOIN public.rag_sources s ON s.id = d.source_id
    CROSS JOIN q
    WHERE s.source_type IN ('policy','faq') AND s.is_active AND d.fts @@ q.tsq
    ORDER BY (s.source_type = 'policy') DESC, ts_rank_cd(d.fts, q.tsq) DESC, d.updated_at DESC, d.id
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

  const specifications = requestedCatalogFacts(intent.technicalQuery ?? message)
    .filter(fact => fact !== 'price' && fact !== 'stock');
  const technicalText = catalogText(intent.technicalQuery ?? message);
  // Coverage is granted only for supported catalog fields on the named SKU.
  const specificQuestion = !/\b(?:cpu|chip|man hinh|oled|pin|camera|hz|cong|hdmi|usb|trong luong|kich thuoc|windows|linux|android)\b/.test(technicalText);
  const part = (informationType: InformationType): EvidencePart => {
    let sufficient = false;
    const liveProduct = hasProductReference && variants.length > 0;
    if (informationType === 'store_price') sufficient = liveProduct && variants.every(row => row.selling_price_vnd !== null);
    if (informationType === 'store_stock') sufficient = liveProduct;
    if (informationType === 'store_policy') sufficient = Boolean(policy?.content.trim());
    if (informationType === 'store_promotion') sufficient = promotions.length > 0;
    if (informationType === 'technical_specification') {
      sufficient = liveProduct && specificQuestion && specifications.length > 0 && variants.every(row => specifications.every(fact => {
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
        return { ...assessment, informationType, technicalQuery: publicTechnicalQuery(informationType, message, intent, variants) };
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

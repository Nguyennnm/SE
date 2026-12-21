import { env } from '../../../config/env.js';
import { searchTechnicalAnswer, type WebTechnicalAnswer } from '../providers/web-search.provider.js';

type StoreInformationType = 'store_price' | 'store_stock' | 'store_promotion' | 'store_policy' | 'cart';
type TechnicalInformationType = 'technical_specification' | 'technical_knowledge' | 'external_product' | 'software_compatibility';
export type InformationType = StoreInformationType | TechnicalInformationType;

const webAllowedTypes: ReadonlySet<InformationType> = new Set([
  'technical_specification', 'technical_knowledge', 'external_product', 'software_compatibility',
]);

export function isTechnicalInformationType(type: InformationType): type is TechnicalInformationType {
  return webAllowedTypes.has(type);
}

type EvidenceAssessment = {
  hasRelevantEvidence: boolean;
  hasRequiredFields: boolean;
  hasAuthoritativeEvidence: boolean;
  requiresFreshExternalInfo: boolean;
};

export function decideEvidenceRoute(input: EvidenceAssessment & {
  informationType: InformationType;
  webSearchEnabled: boolean;
}): 'internal' | 'web' | 'insufficient' {
  const allowedOnWeb = isTechnicalInformationType(input.informationType);
  const sufficient = input.hasRelevantEvidence && input.hasRequiredFields && input.hasAuthoritativeEvidence;

  if (sufficient && !(allowedOnWeb && input.requiresFreshExternalInfo)) return 'internal';
  if (allowedOnWeb && input.webSearchEnabled) return 'web';
  return 'insufficient';
}

export type EvidencePart = EvidenceAssessment & (
  | { informationType: StoreInformationType; technicalQuery?: never }
  | { informationType: TechnicalInformationType; technicalQuery?: string }
);

export type RoutedEvidence = { informationType: InformationType } & (
  | { route: 'internal' | 'insufficient' }
  | { route: 'web'; evidence: WebTechnicalAnswer }
);

// A mixed request supplies separate assessments and a public query for each technical part.
export async function resolveEvidenceParts(parts: readonly EvidencePart[]): Promise<RoutedEvidence[]> {
  const configuredBudget = env.AI_WEB_SEARCH_MAX_CALLS;
  let webCalls = Number.isSafeInteger(configuredBudget) && configuredBudget > 0 ? configuredBudget : 0;
  const enabled = env.AI_ENABLED && env.AI_WEB_SEARCH_ENABLED && env.AI_WEB_SEARCH_PROVIDER === 'tavily';
  const results: RoutedEvidence[] = [];

  for (const part of parts) {
    const { informationType, technicalQuery } = part;
    const route = decideEvidenceRoute({ ...part, webSearchEnabled: enabled && webCalls > 0 });
    if (route !== 'web') {
      results.push({ informationType, route });
      continue;
    }

    if (technicalQuery?.trim()) {
      webCalls--;
      try {
        const evidence = await searchTechnicalAnswer(technicalQuery);
        if (evidence) {
          results.push({ informationType, route: 'web', evidence });
          continue;
        }
      } catch (error) {
        if (env.AI_LOGGING_ENABLED) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          console.warn(`[AI] Technical web lookup failed: ${message}`);
        }
      }
    }

    results.push({ informationType, route: 'insufficient' });
  }

  return results;
}

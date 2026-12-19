import { resolveEvidenceParts } from '../src/modules/ai-advisor/retrieval/evidence-gate.js';

try {
  const [result] = await resolveEvidenceParts([{
    informationType: 'software_compatibility',
    technicalQuery: 'RTX 4050 Laptop GPU có hỗ trợ CUDA để chạy PyTorch không? NVIDIA CUDA compute capability và yêu cầu cài đặt PyTorch CUDA.',
    hasRelevantEvidence: true,
    hasRequiredFields: false,
    hasAuthoritativeEvidence: false,
    requiresFreshExternalInfo: false,
  }]);

  if (result.route !== 'web') throw new Error('No cited technical answer was returned');
  console.dir(result.evidence, { depth: null });
} catch (error) {
  console.error('Web search failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
}

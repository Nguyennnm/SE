import { embedQuery } from '../src/modules/ai-advisor/providers/embedding.provider.js';
import { generateAnswer } from '../src/modules/ai-advisor/providers/llm.provider.js';
import { searchWeb } from '../src/modules/ai-advisor/providers/web-search.provider.js';

async function runCheck(label: string, check: () => Promise<string | number>): Promise<void> {
  try {
    console.log(`${label}: ${await check()}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`${label} failed: ${message}`);
    process.exitCode = 1;
  }
}

await Promise.all([
  runCheck('Embedding dimensions', async () => (await embedQuery('Laptop học Data Science')).length),
  runCheck('LLM response', () => generateAnswer(
    'Bạn là trợ lý tư vấn sản phẩm. Trả lời bằng tiếng Việt.',
    'Giải thích RAM là gì trong một câu.',
  )),
  runCheck('Tavily results', async () => {
    const results = await searchWeb('NVIDIA CUDA GPU compute capability official documentation');
    if (results.length === 0) throw new Error('Tavily returned no results');
    return results.length;
  }),
]);

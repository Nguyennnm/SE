import { z } from 'zod';
import { env } from '../../../config/env.js';

const tavilyResponse = z.object({
  results: z.array(z.object({
    title: z.string(),
    url: z.httpUrl(),
    content: z.string(),
    score: z.number(),
  })),
});

export type WebSearchResult = z.infer<typeof tavilyResponse>['results'][number];

export async function searchWeb(query: string): Promise<WebSearchResult[]> {
  if (!env.AI_ENABLED || !env.AI_WEB_SEARCH_ENABLED) {
    throw new Error('AI web search is disabled');
  }
  if (env.AI_WEB_SEARCH_PROVIDER !== 'tavily') {
    throw new Error('AI_WEB_SEARCH_PROVIDER must be tavily');
  }
  const apiKey = env.TAVILY_API_KEY.trim();
  if (!apiKey) throw new Error('TAVILY_API_KEY is missing');

  const searchQuery = query.trim();
  if (!searchQuery) throw new Error('Web search query is empty');

  const timeoutMs = env.AI_WEB_SEARCH_TIMEOUT_MS;
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: searchQuery,
        search_depth: 'basic',
        max_results: 3,
        auto_parameters: false,
      }),
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`Tavily API returned HTTP ${response.status}`);
    }

    const parsed = tavilyResponse.safeParse(await response.json());
    if (!parsed.success) throw new Error('Invalid Tavily search response');
    return parsed.data.results;
  } catch (error) {
    if (signal.aborted) throw new Error(`Tavily request timed out after ${timeoutMs} ms`);
    if (error instanceof TypeError) throw new Error('Tavily connection failed');
    if (error instanceof SyntaxError) throw new Error('Tavily API returned invalid JSON');
    throw error;
  }
}

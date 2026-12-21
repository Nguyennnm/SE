import { z } from 'zod';
import { env } from '../../../config/env.js';

const completionSchema = z.object({
  choices: z.array(z.object({
    message: z.object({
      content: z.string().nullish(),
      tool_calls: z.array(z.object({
        type: z.literal('function'),
        function: z.object({ name: z.string(), arguments: z.string() }),
      })).optional(),
    }),
  })).min(1),
});

interface ChatTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export class XKiroRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XKiroRequestError';
  }
}

export async function requestXKiroChat(
  model: string,
  instructions: string,
  input: string,
  options: { schema?: Record<string, unknown>; tool?: ChatTool } = {},
) {
  if (!env.AI_ENABLED) throw new Error('AI feature is disabled');
  const key = env.XKIRO_API_KEY.trim();
  if (!key) throw new XKiroRequestError('XKIRO_API_KEY is missing');
  const { schema, tool } = options;
  const signal = AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch('https://api.xkiro.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: instructions }, { role: 'user', content: input }],
        max_tokens: env.AI_MAX_OUTPUT_TOKENS,
        reasoning_effort: 'none',
        ...(schema && { response_format: { type: 'json_schema', json_schema: { name: 'techstore_reply', schema } } }),
        ...(tool && {
          tools: [{ type: 'function', function: tool }],
          tool_choice: { type: 'function', function: { name: tool.name } },
          parallel_tool_calls: false,
        }),
      }),
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new XKiroRequestError(`XKiro API returned HTTP ${response.status}`);
    }
    const result = completionSchema.safeParse(await response.json());
    if (!result.success) throw new XKiroRequestError('XKiro returned an invalid chat response');
    return result.data.choices[0].message;
  } catch (error) {
    if (signal.aborted) throw new XKiroRequestError(`XKiro request timed out after ${env.AI_REQUEST_TIMEOUT_MS} ms`);
    if (error instanceof TypeError) throw new XKiroRequestError('XKiro connection failed');
    if (error instanceof SyntaxError) throw new XKiroRequestError('XKiro returned invalid JSON');
    throw error;
  }
}

import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { env } from '../../../config/env.js';
import { GeminiRequestError, postToGemini } from './gemini.client.js';

const interactionSchema = z.object({
  status: z.literal('completed'),
  steps: z.array(z.object({ type: z.string(), content: z.unknown().optional() })),
});

const outputContentSchema = z.array(z.object({ type: z.string(), text: z.string().optional() }));

async function generateWithModel(model: string, instructions: string, input: string): Promise<string> {
  const response = await postToGemini('/interactions', {
    model,
    system_instruction: instructions,
    input,
    store: false,
    generation_config: {
      max_output_tokens: env.AI_MAX_OUTPUT_TOKENS,
      thinking_level: 'low',
    },
  });

  const interaction = interactionSchema.safeParse(response);
  if (!interaction.success) {
    throw new Error('Incomplete Gemini LLM response');
  }

  const textParts: string[] = [];
  for (const step of interaction.data.steps) {
    if (step.type !== 'model_output') continue;

    const content = outputContentSchema.safeParse(step.content);
    if (!content.success) throw new Error('Invalid Gemini LLM output');
    for (const part of content.data) {
      if (part.type === 'text' && part.text) textParts.push(part.text);
    }
  }

  const answer = textParts.join('').trim();
  if (!answer) throw new Error('Empty Gemini LLM response');
  return answer;
}

export async function generateAnswer(instructions: string, input: string): Promise<string> {
  const primaryModel = env.AI_CHAT_MODEL;
  const lastModel = env.AI_CHAT_FALLBACK_MODEL || primaryModel;
  const models = lastModel === primaryModel ? [primaryModel] : [primaryModel, lastModel];
  const failures: Error[] = [];

  for (const model of models) {
    let retries = 0;
    while (true) {
      try {
        return await generateWithModel(model, instructions, input);
      } catch (error) {
        if (!(error instanceof GeminiRequestError)) throw error;

        const failure = new Error(`${model}: ${error.message}`, { cause: error });
        if (!error.allowsModelFallback) throw failure;

        failures.push(failure);
        if (env.AI_LOGGING_ENABLED) console.warn(`[AI] ${failure.message}`);

        if (model !== lastModel || error.httpStatus !== 503 || retries === 2) break;

        const backoffMs = 1000 * 2 ** retries + Math.floor(Math.random() * 250);
        retries += 1;
        await delay(backoffMs);
      }
    }
  }

  throw new AggregateError(failures, `Gemini generation failed (${failures.map(failure => failure.message).join(' | ')})`);
}

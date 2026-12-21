import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { env } from '../../../config/env.js';
import { chatModels } from './chat-models.js';
import { GeminiRequestError, postToGemini } from './gemini.client.js';
import { requestXKiroChat, XKiroRequestError } from './xkiro.client.js';

const interactionSchema = z.object({
  status: z.literal('completed'),
  steps: z.array(z.object({ type: z.string(), content: z.unknown().optional() })),
});

const outputContentSchema = z.array(z.object({ type: z.string(), text: z.string().optional() }));

async function generateWithGemini(
  model: string,
  instructions: string,
  input: string,
  schema?: Record<string, unknown>,
): Promise<string> {
  const response = await postToGemini('/interactions', {
    model,
    system_instruction: instructions,
    input,
    store: false,
    ...(schema && { response_format: { type: 'text', mime_type: 'application/json', schema } }),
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
  return generate(instructions, input, text => text);
}

export async function generateStructuredAnswer<T extends z.ZodType>(
  validator: T,
  instructions: string,
  input: string,
): Promise<z.output<T>> {
  const { $schema, ...schema } = z.toJSONSchema(validator);
  return generate(instructions, input, text => {
    try {
      return validator.parse(JSON.parse(text));
    } catch {
      throw new InvalidStructuredOutputError('Response did not match the requested JSON schema');
    }
  }, schema);
}

class InvalidStructuredOutputError extends Error {}

async function generate<T>(
  instructions: string,
  input: string,
  parse: (text: string) => T,
  schema?: Record<string, unknown>,
): Promise<T> {
  const models = chatModels();
  const failures: Error[] = [];

  for (const model of models) {
    const { provider, id } = model;
    let retries = 0;
    while (true) {
      try {
        const content = provider === 'xkiro'
          ? (await requestXKiroChat(id, instructions, input, { schema })).content?.trim()
          : await generateWithGemini(id, instructions, input, schema);
        if (!content) throw new InvalidStructuredOutputError('Model returned an empty answer');
        const text = provider === 'xkiro' && schema ? content.replace(/^```(?:json)?\s*|\s*```$/gi, '') : content;
        const output = parse(text);
        if (env.AI_LOGGING_ENABLED) console.info(`[AI] ${id}: ${schema ? 'structured reply' : 'reply'} OK`);
        return output;
      } catch (error) {
        if (!(error instanceof GeminiRequestError || error instanceof XKiroRequestError || error instanceof InvalidStructuredOutputError)) throw error;
        const failure = new Error(`${id}: ${error.message}`, { cause: error });
        if (error instanceof GeminiRequestError && !error.allowsModelFallback) throw failure;

        failures.push(failure);
        if (env.AI_LOGGING_ENABLED) console.warn(`[AI] ${failure.message}`);

        if (!(error instanceof GeminiRequestError) || model !== models.at(-1) || error.httpStatus !== 503 || retries === 2) break;

        const backoffMs = 1000 * 2 ** retries + Math.floor(Math.random() * 250);
        retries += 1;
        await delay(backoffMs);
      }
    }
  }

  const label = models.every(model => model.provider === 'gemini') ? 'Gemini' : 'AI';
  throw new AggregateError(failures, `${label} generation failed (${failures.map(failure => failure.message).join(' | ')})`);
}

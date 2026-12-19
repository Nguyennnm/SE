import { z } from 'zod';
import { env } from '../../../config/env.js';
import { postToGemini } from './gemini.client.js';

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const batchSize = env.AI_EMBEDDING_BATCH_SIZE;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1) {
    throw new Error('AI_EMBEDDING_BATCH_SIZE must be a positive integer');
  }

  const dimensions = env.AI_EMBEDDING_DIMENSIONS;
  if (!Number.isSafeInteger(dimensions) || dimensions < 1) {
    throw new Error('AI_EMBEDDING_DIMENSIONS must be a positive integer');
  }

  const modelId = env.AI_EMBEDDING_MODEL.replace(/^models\//, '');
  const model = `models/${modelId}`;
  const responseSchema = z.object({
    embeddings: z.array(z.object({ values: z.array(z.number()).length(dimensions) })),
  });

  const vectors: number[][] = [];
  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize);
    const response = await postToGemini(`/models/${encodeURIComponent(modelId)}:batchEmbedContents`, {
      requests: batch.map(text => ({
        model,
        content: { parts: [{ text }] },
        outputDimensionality: dimensions,
      })),
    });

    const parsed = responseSchema.safeParse(response);
    if (!parsed.success || parsed.data.embeddings.length !== batch.length) {
      throw new Error('Invalid Gemini embedding response');
    }
    vectors.push(...parsed.data.embeddings.map(embedding => embedding.values));
  }

  return vectors;
}

export async function embedQuery(text: string): Promise<number[]> {
  const [embedding] = await embedTexts([text]);
  return embedding;
}

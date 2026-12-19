import { env } from '../../../config/env.js';

const apiBaseUrl = 'https://generativelanguage.googleapis.com/v1beta';

export class GeminiRequestError extends Error {
  constructor(
    message: string,
    readonly allowsModelFallback: boolean,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'GeminiRequestError';
  }
}

export async function postToGemini(
  endpoint: '/interactions' | `/models/${string}:batchEmbedContents`,
  payload: object,
): Promise<unknown> {
  if (!env.AI_ENABLED) {
    throw new Error('AI feature is disabled');
  }
  if (env.AI_PROVIDER !== 'gemini') {
    throw new Error('AI_PROVIDER must be gemini');
  }
  if (!env.GEMINI_API_KEY.trim()) {
    throw new Error('GEMINI_API_KEY is missing');
  }

  const signal = AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBaseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY.trim(),
      },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal,
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      const { status } = response;
      const allowsModelFallback = [404, 408, 429].includes(status) || status >= 500;
      throw new GeminiRequestError(`Gemini API returned HTTP ${status}`, allowsModelFallback, status);
    }

    return await response.json();
  } catch (error) {
    if (signal.aborted) {
      throw new GeminiRequestError(`Gemini request timed out after ${env.AI_REQUEST_TIMEOUT_MS} ms`, true);
    }
    if (error instanceof TypeError) {
      throw new GeminiRequestError('Gemini connection failed', false);
    }
    if (error instanceof SyntaxError) {
      throw new GeminiRequestError('Gemini API returned invalid JSON', false);
    }
    throw error;
  }
}

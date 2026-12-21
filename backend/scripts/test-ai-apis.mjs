import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

const timeoutMs = 30_000;
const primaryModel = process.env.AI_CHAT_MODEL?.trim() || 'gemini-helium';
const fallbackModel = process.env.AI_CHAT_FALLBACK_MODEL?.trim() || 'gemini-3.5-flash-lite';

async function postJson(url, apiKeyName, authHeaders, body) {
  const apiKey = process.env[apiKeyName]?.trim();
  if (!apiKey) throw new Error(`Thiếu ${apiKeyName}.`);

  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(apiKey) },
      body: JSON.stringify(body),
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`HTTP ${response.status}`);
    }
    return { status: response.status, data: await response.json() };
  } catch (error) {
    if (signal.aborted) throw new Error(`Quá thời gian chờ ${timeoutMs / 1000} giây.`);
    if (error instanceof TypeError) throw new Error('Không kết nối được API.');
    if (error instanceof SyntaxError) throw new Error('API trả về JSON không hợp lệ.');
    throw error;
  }
}

async function testGemini(model) {
  const { status, data } = await postJson(
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    'GEMINI_API_KEY',
    key => ({ 'x-goog-api-key': key }),
    {
      model,
      input: 'Trả lời đúng một từ: OK',
      store: false,
      generation_config: { thinking_level: 'low', max_output_tokens: 128 },
    },
  );
  const hasText = Array.isArray(data?.steps) && data.steps.some(step =>
    step?.type === 'model_output' && Array.isArray(step.content) && step.content.some(part =>
      part?.type === 'text' && typeof part.text === 'string' && part.text.trim(),
    ),
  );
  if (data?.status !== 'completed' || !hasText) {
    throw new Error(`HTTP ${status}, Gemini chưa trả về phản hồi văn bản hoàn chỉnh.`);
  }
  return `HTTP ${status}, đã nhận phản hồi văn bản.`;
}

async function testTavily() {
  const { status, data } = await postJson(
    'https://api.tavily.com/search',
    'TAVILY_API_KEY',
    key => ({ Authorization: `Bearer ${key}` }),
    { query: 'PostgreSQL official documentation', search_depth: 'basic', max_results: 1 },
  );
  if (!Array.isArray(data?.results) || !data.results.some(result => typeof result?.url === 'string' && result.url.trim())) {
    throw new Error(`HTTP ${status}, Tavily chưa trả về kết quả tìm kiếm.`);
  }
  return `HTTP ${status}, đã nhận ${data.results.length} kết quả tìm kiếm.`;
}

async function runCheck(name, check) {
  try {
    console.log(`PASS ${name} — ${await check()}`);
  } catch (error) {
    console.error(`FAIL ${name} — ${error instanceof Error ? error.message : 'Lỗi không xác định.'}`);
    process.exitCode = 1;
  }
}

await Promise.all([
  runCheck(`Gemini chính (${primaryModel})`, () => testGemini(primaryModel)),
  runCheck(`Gemini dự phòng (${fallbackModel})`, () => testGemini(fallbackModel)),
  runCheck('Tavily Search', testTavily),
]);

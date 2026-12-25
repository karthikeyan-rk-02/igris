import { CHAT_LIMITS, resolveTitleModelId } from '../server/config.ts';
import { getGeminiClient, isGeminiConfigured } from '../server/gemini.ts';
import { SlidingWindowRateLimiter } from '../server/rateLimiter.ts';
import {
  buildFallbackTitle,
  sanitizeTitleOutput,
  validateTitlePayload,
} from '../server/validation.ts';
import {
  type ApiRequest,
  type ApiResponse,
  ensureMethod,
  getClientIp,
  readJsonBody,
  sendJson,
  setSecurityHeaders,
} from './_utils.ts';

const titleLimiter = new SlidingWindowRateLimiter(CHAT_LIMITS.rateLimitWindowMs, 40);

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  setSecurityHeaders(res);
  if (!ensureMethod(req, res, 'POST')) return;

  const clientIp = getClientIp(req);
  const limitCheck = titleLimiter.check(clientIp);
  if (!limitCheck.allowed) {
    sendJson(res, 429, { error: 'Rate limit exceeded' });
    return;
  }

  const bodyResult = await readJsonBody(req);
  if (!bodyResult.ok) {
    sendJson(res, bodyResult.status, { error: bodyResult.message });
    return;
  }

  const parsed = validateTitlePayload(bodyResult.body);
  if (!parsed.ok || !parsed.data) {
    sendJson(res, 400, { error: parsed.error || 'Invalid prompt' });
    return;
  }

  const { prompt } = parsed.data;
  if (!isGeminiConfigured()) {
    sendJson(res, 200, { title: buildFallbackTitle(prompt) });
    return;
  }

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: resolveTitleModelId(),
      input: prompt,
      system_instruction:
        'Generate a concise, natural 3 to 5 word title summarizing this chat message. Return only the plain title text with no quotes, no markdown, and no trailing punctuation.',
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    });

    const title = sanitizeTitleOutput(interaction.output_text ?? '', prompt);
    sendJson(res, 200, { title });
  } catch (error) {
    console.warn(`[IGRIS /api/title] fallback used: ${(error as Error)?.message || 'error'}`);
    sendJson(res, 200, { title: buildFallbackTitle(prompt) });
  }
}

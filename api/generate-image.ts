import {
  CHAT_LIMITS,
  isImageGenerationEnabled,
  resolveImageGenerationModel,
} from '../server/config.ts';
import {
  classifyImageGenerationError,
  getGeminiClient,
  isGeminiConfigured,
} from '../server/gemini.ts';
import { SlidingWindowRateLimiter } from '../server/rateLimiter.ts';
import {
  extractGeneratedImageFromInteraction,
  validateImageGeneratePayload,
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

const imageLimiter = new SlidingWindowRateLimiter(CHAT_LIMITS.rateLimitWindowMs, 10);

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  setSecurityHeaders(res);
  if (!ensureMethod(req, res, 'POST')) return;

  const clientIp = getClientIp(req);
  const limitCheck = imageLimiter.check(clientIp);
  if (!limitCheck.allowed) {
    res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
    sendJson(res, 429, {
      code: 'QUOTA_EXCEEDED',
      message: `Too many image requests. Please wait ${limitCheck.retryAfterSec}s before trying again.`,
      retryable: true,
    });
    return;
  }

  const bodyResult = await readJsonBody(req);
  if (!bodyResult.ok) {
    sendJson(res, bodyResult.status, {
      code: bodyResult.code,
      message: bodyResult.message,
      retryable: false,
    });
    return;
  }

  const parsed = validateImageGeneratePayload(bodyResult.body);
  if (!parsed.ok || !parsed.data) {
    sendJson(res, 400, {
      code: 'INVALID_REQUEST',
      message: parsed.error || 'Invalid image request.',
      retryable: false,
    });
    return;
  }

  if (!isGeminiConfigured()) {
    const info = classifyImageGenerationError({ code: 'NOT_CONFIGURED' });
    sendJson(res, info.status, {
      code: info.code,
      message: info.message,
      retryable: info.retryable,
    });
    return;
  }

  if (!isImageGenerationEnabled()) {
    sendJson(res, 503, {
      code: 'IMAGE_GEN_DISABLED',
      message:
        'Image generation is currently disabled on the server. Set ENABLE_IMAGE_GENERATION=true in your server environment.',
      retryable: false,
    });
    return;
  }

  const { prompt, aspectRatio } = parsed.data;
  const imageModel = resolveImageGenerationModel();

  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create(
      {
        model: imageModel,
        input: prompt,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
        store: false,
      },
      { maxRetries: 0, signal: abortController.signal }
    );

    if (clientClosed || res.writableEnded) return;

    const extracted = extractGeneratedImageFromInteraction(interaction);
    if (!extracted) {
      const refusalText =
        typeof interaction.output_text === 'string' && interaction.output_text.trim()
          ? ` (${interaction.output_text.trim().slice(0, 180)})`
          : '';
      sendJson(res, 502, {
        code: 'NO_IMAGE_OUTPUT',
        message: `The image model did not return image data${refusalText}. Try rephrasing your prompt.`,
        retryable: true,
      });
      return;
    }

    sendJson(res, 200, {
      mimeType: extracted.mimeType,
      base64Data: extracted.base64Data,
      dataUrl: `data:${extracted.mimeType};base64,${extracted.base64Data}`,
      aspectRatio,
      prompt,
      metadata: {
        generatedAt: Date.now(),
        mimeType: extracted.mimeType,
        aspectRatio,
      },
    });
  } catch (error) {
    if (clientClosed || (error as Error)?.name === 'AbortError') {
      if (!res.writableEnded) res.end();
      return;
    }
    const info = classifyImageGenerationError(error);
    console.error(
      `[IGRIS /api/generate-image] (${imageModel}) ${info.code}: ${(error as Error)?.message || 'error'}`
    );
    sendJson(res, info.status, {
      code: info.code,
      message: info.message,
      retryable: info.retryable,
    });
  }
}

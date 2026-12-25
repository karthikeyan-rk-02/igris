import {
  CHAT_LIMITS,
  IGRIS_SYSTEM_INSTRUCTION,
  resolveInternalModelId,
} from '../server/config.ts';
import { classifyGeminiError, getGeminiClient, isGeminiConfigured } from '../server/gemini.ts';
import { SlidingWindowRateLimiter } from '../server/rateLimiter.ts';
import { buildInteractionsInput, validateChatPayload } from '../server/validation.ts';
import type { ChatStreamEvent } from '../src/types/chat.ts';
import {
  type ApiRequest,
  type ApiResponse,
  ensureMethod,
  getClientIp,
  readJsonBody,
  sendJson,
  setSecurityHeaders,
} from './_utils.ts';

const chatLimiter = new SlidingWindowRateLimiter(
  CHAT_LIMITS.rateLimitWindowMs,
  CHAT_LIMITS.rateLimitMaxRequests
);

function writeSseEvent(res: ApiResponse, event: ChatStreamEvent): void {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  setSecurityHeaders(res);
  if (!ensureMethod(req, res, 'POST')) return;

  const clientIp = getClientIp(req);
  const limitCheck = chatLimiter.check(clientIp);
  if (!limitCheck.allowed) {
    res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
    sendJson(res, 429, {
      code: 'RATE_LIMITED',
      message: `Too many requests. Please wait ${limitCheck.retryAfterSec}s before sending another command.`,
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

  const parsed = validateChatPayload(bodyResult.body);
  if (!parsed.ok || !parsed.data) {
    sendJson(res, 400, {
      code: 'INVALID_REQUEST',
      message: parsed.error || 'Invalid chat request.',
      retryable: false,
    });
    return;
  }

  const { publicModel, messages } = parsed.data;
  const internalModel = resolveInternalModelId(publicModel);
  const input = buildInteractionsInput(messages);

  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  if (!isGeminiConfigured()) {
    const info = classifyGeminiError({ code: 'NOT_CONFIGURED' });
    sendJson(res, info.status, {
      code: info.code,
      message: info.message,
      retryable: info.retryable,
    });
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  writeSseEvent(res, { type: 'meta', model: publicModel });

  const keepAliveTimer = setInterval(() => {
    if (!clientClosed && !res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 10_000);

  try {
    const ai = getGeminiClient();
    const stream = await ai.interactions.create(
      {
        model: internalModel,
        input,
        system_instruction: IGRIS_SYSTEM_INSTRUCTION,
        stream: true,
        store: false,
      },
      { signal: abortController.signal }
    );

    let emittedChars = 0;

    for await (const event of stream) {
      if (clientClosed || res.writableEnded) {
        break;
      }
      if (
        event.event_type === 'step.delta' &&
        event.delta?.type === 'text' &&
        event.delta?.text
      ) {
        emittedChars += event.delta.text.length;
        writeSseEvent(res, { type: 'delta', text: event.delta.text });
      } else if (event.event_type === 'interaction.completed' && emittedChars === 0) {
        const maybeOutput = (event.interaction as { output_text?: unknown } | undefined)
          ?.output_text;
        if (typeof maybeOutput === 'string' && maybeOutput.trim()) {
          emittedChars += maybeOutput.length;
          writeSseEvent(res, { type: 'delta', text: maybeOutput });
        }
      }
    }

    if (!clientClosed && !res.writableEnded) {
      if (emittedChars === 0) {
        writeSseEvent(res, {
          type: 'error',
          code: 'EMPTY_RESPONSE',
          message:
            'No response was returned by the selected model. Please retry or switch to Recommended mode.',
          retryable: true,
        });
      } else {
        writeSseEvent(res, { type: 'done' });
      }
      res.end();
    }
  } catch (error) {
    if (clientClosed || (error as Error)?.name === 'AbortError') {
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    const info = classifyGeminiError(error);
    console.error(`[IGRIS /api/chat] ${info.code}: ${(error as Error)?.message || 'Unknown error'}`);
    writeSseEvent(res, {
      type: 'error',
      code: info.code,
      message: info.message,
      retryable: info.retryable,
    });
    res.end();
  } finally {
    clearInterval(keepAliveTimer);
  }
}

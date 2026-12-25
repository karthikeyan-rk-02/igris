import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CHAT_LIMITS,
  DEFAULT_PUBLIC_MODEL,
  IGRIS_SYSTEM_INSTRUCTION,
  isImageGenerationEnabled,
  PUBLIC_MODELS,
  resolveImageGenerationModel,
  resolveInternalModelId,
  TITLE_MODEL_ID,
} from './server/config.ts';
import {
  classifyGeminiError,
  classifyImageGenerationError,
  getGeminiClient,
  isGeminiConfigured,
} from './server/gemini.ts';
import { SlidingWindowRateLimiter } from './server/rateLimiter.ts';
import {
  buildFallbackTitle,
  buildInteractionsInput,
  extractGeneratedImageFromInteraction,
  sanitizeTitleOutput,
  validateChatPayload,
  validateImageGeneratePayload,
  validateTitlePayload,
} from './server/validation.ts';
import type { ChatStreamEvent } from './src/types/chat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const chatLimiter = new SlidingWindowRateLimiter(
  CHAT_LIMITS.rateLimitWindowMs,
  CHAT_LIMITS.rateLimitMaxRequests
);
const imageLimiter = new SlidingWindowRateLimiter(CHAT_LIMITS.rateLimitWindowMs, 10);
const titleLimiter = new SlidingWindowRateLimiter(CHAT_LIMITS.rateLimitWindowMs, 40);

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function writeSseEvent(res: Response, event: ChatStreamEvent): void {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  // Elevated limit to accommodate base64 image uploads (validated per attachment in validation.ts)
  app.use(express.json({ limit: '16mb' }));

  app.use(
    (err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
      if (err?.type === 'entity.too.large') {
        res.status(413).json({
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload is too large. Try using smaller images.',
        });
        return;
      }
      if (err instanceof SyntaxError && err.status === 400) {
        res.status(400).json({
          code: 'INVALID_JSON',
          message: 'Invalid JSON request body.',
        });
        return;
      }
      next(err);
    }
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      configured: isGeminiConfigured(),
      imageGenerationAvailable: isImageGenerationEnabled(),
      defaultModel: DEFAULT_PUBLIC_MODEL,
    });
  });

  // Returns ONLY IGRIS-branded public model names (never internal provider IDs)
  app.get('/api/models', (_req, res) => {
    res.json({
      configured: isGeminiConfigured(),
      imageGenerationAvailable: isImageGenerationEnabled(),
      defaultModel: DEFAULT_PUBLIC_MODEL,
      models: PUBLIC_MODELS,
    });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const limitCheck = chatLimiter.check(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: `Too many requests. Please wait ${limitCheck.retryAfterSec}s before sending another command.`,
        retryable: true,
      });
      return;
    }

    const parsed = validateChatPayload(req.body);
    if (!parsed.ok || !parsed.data) {
      res.status(400).json({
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
      res.status(info.status).json({
        code: info.code,
        message: info.message,
        retryable: info.retryable,
      });
      return;
    }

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
  });

  const handleGenerateImage = async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const limitCheck = imageLimiter.check(clientIp);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        message: `Too many image requests. Please wait ${limitCheck.retryAfterSec}s before trying again.`,
        retryable: true,
      });
      return;
    }

    const parsed = validateImageGeneratePayload(req.body);
    if (!parsed.ok || !parsed.data) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        message: parsed.error || 'Invalid image request.',
        retryable: false,
      });
      return;
    }

    if (!isGeminiConfigured()) {
      const info = classifyImageGenerationError({ code: 'NOT_CONFIGURED' });
      res.status(info.status).json({
        code: info.code,
        message: info.message,
        retryable: info.retryable,
      });
      return;
    }

    if (!isImageGenerationEnabled()) {
      res.status(503).json({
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
        res.status(502).json({
          code: 'NO_IMAGE_OUTPUT',
          message: `The image model did not return image data${refusalText}. Try rephrasing your prompt.`,
          retryable: true,
        });
        return;
      }

      res.json({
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
      res.status(info.status).json({
        code: info.code,
        message: info.message,
        retryable: info.retryable,
      });
    }
  };

  // Dedicated image generation endpoint (+ alias for backward compatibility)
  app.post('/api/generate-image', handleGenerateImage);
  app.post('/api/images/generate', handleGenerateImage);

  app.post('/api/title', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const limitCheck = titleLimiter.check(clientIp);
    if (!limitCheck.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded' });
      return;
    }

    const parsed = validateTitlePayload(req.body);
    if (!parsed.ok || !parsed.data) {
      res.status(400).json({ error: parsed.error || 'Invalid prompt' });
      return;
    }

    const { prompt } = parsed.data;
    if (!isGeminiConfigured()) {
      res.json({ title: buildFallbackTitle(prompt) });
      return;
    }

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: TITLE_MODEL_ID,
        input: prompt,
        system_instruction:
          'Generate a concise, natural 3 to 5 word title summarizing this chat message. Return only the plain title text with no quotes, no markdown, and no trailing punctuation.',
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      });

      const title = sanitizeTitleOutput(interaction.output_text ?? '', prompt);
      res.json({ title });
    } catch (error) {
      console.warn(`[IGRIS /api/title] fallback used: ${(error as Error)?.message || 'error'}`);
      res.json({ title: buildFallbackTitle(prompt) });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const enableHmr = process.env.ENABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr,
        watch: enableHmr ? {} : null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const projectRoot = fs.existsSync(path.resolve(__dirname, '../dist'))
      ? path.resolve(__dirname, '..')
      : __dirname;
    const distDir = path.resolve(projectRoot, 'dist');

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ code: 'NOT_FOUND', message: 'API endpoint not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IGRIS server listening on http://localhost:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IGRIS server:', err);
  process.exit(1);
});

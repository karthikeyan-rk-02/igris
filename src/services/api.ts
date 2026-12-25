import type {
  ChatStreamEvent,
  ImageAspectRatio,
  ImageGenerateResponse,
  Message,
  ModelsApiResponse,
  PublicModelId,
} from '../types/chat.ts';
import {
  extractSseDataLines,
  parseNonStreamChatError,
  resolveApiUrl,
} from '../utils/apiErrorHelpers.ts';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string | undefined;

export async function fetchAvailableModels(): Promise<ModelsApiResponse> {
  const response = await fetch(resolveApiUrl('/api/models', API_BASE_URL), {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Unable to load available models.');
  }

  return (await response.json()) as ModelsApiResponse;
}

export interface StreamChatParams {
  model: PublicModelId;
  messages: Array<Pick<Message, 'role' | 'content' | 'attachments'>>;
  signal: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
}

export async function streamChatCompletion({
  model,
  messages,
  signal,
  onEvent,
}: StreamChatParams): Promise<void> {
  const response = await fetch(resolveApiUrl('/api/chat', API_BASE_URL), {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    },
    body: JSON.stringify({ model, messages }),
    signal,
  });

  const contentType = response.headers.get('content-type') || '';

  if (!response.ok || !contentType.toLowerCase().includes('text/event-stream')) {
    let rawBody = '';
    try {
      rawBody = await response.text();
    } catch {
      // Unable to read response body
    }

    const parsed = parseNonStreamChatError({
      status: response.status,
      contentType,
      rawBody,
    });

    console.error('[IGRIS /api/chat]', {
      status: response.status,
      contentType,
      code: parsed.code,
      bodyPreview: rawBody.slice(0, 200),
    });

    onEvent({
      type: 'error',
      code: parsed.code,
      message: parsed.message,
      retryable: parsed.retryable,
    });
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    onEvent({
      type: 'error',
      code: 'NO_STREAM',
      message: 'Streaming response was unavailable. Please try again.',
      retryable: true,
    });
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let receivedDone = false;

  const processChunk = (chunk: string) => {
    const dataLines = extractSseDataLines(chunk);
    for (const rawJson of dataLines) {
      try {
        const event = JSON.parse(rawJson) as ChatStreamEvent;
        if (event.type === 'done' || event.type === 'error') {
          receivedDone = true;
        }
        onEvent(event);
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        processChunk(chunk);
      }
    }

    // Flush any remaining decoder bytes and trailing SSE event lacking final blank line
    buffer += decoder.decode();
    if (buffer.trim()) {
      processChunk(buffer);
    }

    if (!receivedDone && !signal.aborted) {
      onEvent({ type: 'done' });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function requestImageGeneration(
  prompt: string,
  aspectRatio: ImageAspectRatio,
  signal: AbortSignal
): Promise<
  | { ok: true; data: ImageGenerateResponse }
  | { ok: false; code: string; message: string; retryable: boolean }
> {
  const response = await fetch(resolveApiUrl('/api/generate-image', API_BASE_URL), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, aspectRatio }),
    signal,
  });

  if (!response.ok) {
    let message = 'Image generation failed. Please try again.';
    let code = `HTTP_${response.status}`;
    let retryable = response.status >= 500 && response.status !== 503;

    try {
      const payload = (await response.json()) as {
        message?: string;
        code?: string;
        retryable?: boolean;
      };
      if (payload.message) message = payload.message;
      if (payload.code) code = payload.code;
      if (typeof payload.retryable === 'boolean') retryable = payload.retryable;
    } catch {
      // Fallback
    }

    return { ok: false, code, message, retryable };
  }

  const data = (await response.json()) as ImageGenerateResponse;
  return { ok: true, data };
}

export async function generateConversationTitle(prompt: string): Promise<string | null> {
  try {
    const response = await fetch(resolveApiUrl('/api/title', API_BASE_URL), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { title?: string };
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
  } catch {
    return null;
  }
}

import type {
  ChatStreamEvent,
  ImageAspectRatio,
  ImageGenerateResponse,
  Message,
  ModelsApiResponse,
  PublicModelId,
} from '../types/chat.ts';

export async function fetchAvailableModels(): Promise<ModelsApiResponse> {
  const response = await fetch('/api/models', {
    method: 'GET',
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
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages }),
    signal,
  });

  const contentType = response.headers.get('content-type') || '';

  if (!response.ok || !contentType.includes('text/event-stream')) {
    let message = 'Unable to generate a response right now. Please try again.';
    let code = `HTTP_${response.status}`;
    let retryable = response.status >= 500 || response.status === 429;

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
      // Fallback to default message when response body is not JSON
    }

    onEvent({ type: 'error', code, message, retryable });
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

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const line = chunk.split('\n').find((entry) => entry.startsWith('data:'));
        if (!line) continue;

        const rawJson = line.slice(5).trim();
        if (!rawJson) continue;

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
  const response = await fetch('/api/generate-image', {
    method: 'POST',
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
    const response = await fetch('/api/title', {
      method: 'POST',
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

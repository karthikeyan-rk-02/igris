import type { ImageAspectRatio, PublicModelId } from '../src/types/chat.ts';
import {
  ALLOWED_ASPECT_RATIOS,
  ALLOWED_IMAGE_MIME_TYPES,
  CHAT_LIMITS,
  normalizePublicModelId,
} from './config.ts';

export interface ValidatedAttachment {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: string;
}

export interface ValidatedChatMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ValidatedAttachment[];
}

export interface ValidatedChatRequest {
  publicModel: PublicModelId;
  messages: ValidatedChatMessage[];
}

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export function parseDataUrlImage(
  dataUrl: string,
  declaredMime?: string
): ValidatedAttachment | null {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) return null;

  const mime = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
  if (declaredMime && declaredMime !== mime) return null;
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) return null;

  const data = match[2];
  if (!data || data.length > CHAT_LIMITS.maxAttachmentBase64Chars) {
    return null;
  }

  return { mimeType: mime, data };
}

export function validateChatPayload(body: unknown): ValidationResult<ValidatedChatRequest> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const rawModel = typeof record.model === 'string' ? record.model.trim() : undefined;
  const publicModel = normalizePublicModelId(rawModel);

  if (!Array.isArray(record.messages) || record.messages.length === 0) {
    return { ok: false, error: 'At least one message is required.' };
  }

  if (record.messages.length > CHAT_LIMITS.maxMessages) {
    return {
      ok: false,
      error: `Conversation history exceeds the maximum of ${CHAT_LIMITS.maxMessages} messages per request.`,
    };
  }

  const validated: ValidatedChatMessage[] = [];
  let totalChars = 0;

  for (const item of record.messages) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Each message must be an object with role and content.' };
    }
    const msg = item as Record<string, unknown>;
    if (msg.role !== 'user' && msg.role !== 'assistant') {
      return { ok: false, error: 'Message role must be "user" or "assistant".' };
    }
    if (typeof msg.content !== 'string') {
      return { ok: false, error: 'Message content must be a string.' };
    }

    const trimmed = msg.content.trim();
    const parsedAttachments: ValidatedAttachment[] = [];

    if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
      if (msg.role !== 'user') {
        return { ok: false, error: 'Attachments are only supported on user messages.' };
      }
      if (msg.attachments.length > CHAT_LIMITS.maxAttachmentsPerMessage) {
        return {
          ok: false,
          error: `You can attach up to ${CHAT_LIMITS.maxAttachmentsPerMessage} images per message.`,
        };
      }
      for (const att of msg.attachments) {
        if (!att || typeof att !== 'object') {
          return { ok: false, error: 'Invalid image attachment.' };
        }
        const attObj = att as Record<string, unknown>;
        const dataUrl = typeof attObj.dataUrl === 'string' ? attObj.dataUrl : '';
        const mime = typeof attObj.mimeType === 'string' ? attObj.mimeType : undefined;
        const parsed = parseDataUrlImage(dataUrl, mime);
        if (!parsed) {
          return {
            ok: false,
            error: 'Unsupported or oversized image attachment. Use PNG, JPEG, or WebP under 4 MB.',
          };
        }
        parsedAttachments.push(parsed);
      }
    }

    if (!trimmed && parsedAttachments.length === 0) {
      continue;
    }

    if (trimmed.length > CHAT_LIMITS.maxMessageChars) {
      return {
        ok: false,
        error: `A single message cannot exceed ${CHAT_LIMITS.maxMessageChars.toLocaleString()} characters.`,
      };
    }

    totalChars += trimmed.length;
    if (totalChars > CHAT_LIMITS.maxTotalChars) {
      return {
        ok: false,
        error: 'Total conversation payload is too large. Start a new chat or shorten your prompt.',
      };
    }

    validated.push({
      role: msg.role,
      content: trimmed || 'Please analyze the attached image.',
      ...(parsedAttachments.length > 0 ? { attachments: parsedAttachments } : {}),
    });
  }

  if (validated.length === 0) {
    return { ok: false, error: 'Messages cannot be empty.' };
  }

  if (validated[validated.length - 1].role !== 'user') {
    return { ok: false, error: 'The latest message must be from the user.' };
  }

  return { ok: true, data: { publicModel, messages: validated } };
}

export function validateTitlePayload(body: unknown): ValidationResult<{ prompt: string }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  if (typeof record.prompt !== 'string') {
    return { ok: false, error: 'Prompt must be a string.' };
  }
  const prompt = record.prompt.trim().slice(0, 1000);
  if (!prompt) {
    return { ok: false, error: 'Prompt cannot be empty.' };
  }
  return { ok: true, data: { prompt } };
}

export function validateImageGeneratePayload(
  body: unknown
): ValidationResult<{ prompt: string; aspectRatio: ImageAspectRatio }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  if (typeof record.prompt !== 'string') {
    return { ok: false, error: 'An image description is required.' };
  }
  const prompt = record.prompt.trim();
  if (!prompt) {
    return { ok: false, error: 'Please describe the image you want to create.' };
  }
  if (prompt.length > CHAT_LIMITS.maxImagePromptChars) {
    return {
      ok: false,
      error: `Image descriptions must be under ${CHAT_LIMITS.maxImagePromptChars.toLocaleString()} characters.`,
    };
  }
  const rawRatio = typeof record.aspectRatio === 'string' ? record.aspectRatio.trim() : '1:1';
  const aspectRatio: ImageAspectRatio = ALLOWED_ASPECT_RATIOS.includes(
    rawRatio as ImageAspectRatio
  )
    ? (rawRatio as ImageAspectRatio)
    : '1:1';

  return { ok: true, data: { prompt, aspectRatio } };
}

export type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string };

export interface InteractionStepInput {
  type: 'user_input' | 'model_output';
  content: InteractionContentBlock[];
}

/**
 * Converts validated multi-turn text + image history into stateless Interactions API steps.
 */
export function buildInteractionsInput(
  messages: ValidatedChatMessage[]
): string | InteractionContentBlock[] | InteractionStepInput[] {
  if (messages.length === 1 && messages[0].role === 'user') {
    const only = messages[0];
    if (!only.attachments || only.attachments.length === 0) {
      return only.content;
    }
    return [
      ...only.attachments.map((att) => ({
        type: 'image' as const,
        mime_type: att.mimeType,
        data: att.data,
      })),
      { type: 'text' as const, text: only.content },
    ];
  }

  return messages.map((msg) => {
    const blocks: InteractionContentBlock[] = [];
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        blocks.push({ type: 'image', mime_type: att.mimeType, data: att.data });
      }
    }
    blocks.push({ type: 'text', text: msg.content });
    return {
      type: msg.role === 'user' ? 'user_input' : 'model_output',
      content: blocks,
    };
  });
}

export function sanitizeTitleOutput(raw: string, fallbackPrompt: string): string {
  const cleaned = raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["'`#\-\s*]+|["'`\s*.,!?:;]+$/g, '')
    .trim();

  if (cleaned.length >= 2 && cleaned.length <= 60) {
    return cleaned;
  }
  return buildFallbackTitle(fallbackPrompt);
}

export function buildFallbackTitle(prompt: string): string {
  const normalized = prompt.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'New chat';
  const words = normalized.split(' ');
  const candidate = words.slice(0, 6).join(' ');
  if (candidate.length <= 44) return candidate;
  return `${candidate.slice(0, 41).trimEnd()}...`;
}

export interface ExtractedImageOutput {
  mimeType: string;
  base64Data: string;
}

/**
 * Extracts real base64 image data from an Interactions API response.
 * Strictly ignores plain text responses so text is never treated as an image.
 */
export function extractGeneratedImageFromInteraction(
  interaction: unknown
): ExtractedImageOutput | null {
  if (!interaction || typeof interaction !== 'object') return null;
  const obj = interaction as {
    output_image?: { data?: unknown; mime_type?: unknown };
    steps?: Array<{
      type?: unknown;
      content?: Array<{ type?: unknown; data?: unknown; mime_type?: unknown }>;
    }>;
  };

  if (
    obj.output_image &&
    typeof obj.output_image.data === 'string' &&
    obj.output_image.data.trim().length > 0
  ) {
    const mime =
      typeof obj.output_image.mime_type === 'string' && obj.output_image.mime_type.startsWith('image/')
        ? obj.output_image.mime_type
        : 'image/png';
    return { mimeType: mime, base64Data: obj.output_image.data.trim() };
  }

  if (Array.isArray(obj.steps)) {
    for (const step of obj.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (
            block?.type === 'image' &&
            typeof block.data === 'string' &&
            block.data.trim().length > 0
          ) {
            const mime =
              typeof block.mime_type === 'string' && block.mime_type.startsWith('image/')
                ? block.mime_type
                : 'image/png';
            return { mimeType: mime, base64Data: block.data.trim() };
          }
        }
      }
    }
  }

  return null;
}


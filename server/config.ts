import type { ImageAspectRatio, ModelOption, PublicModelId } from '../src/types/chat.ts';

/**
 * Public-facing IGRIS model options. Provider-specific identifiers stay
 * strictly server-side and are never returned to the browser.
 */
export const PUBLIC_MODELS: ModelOption[] = [
  {
    id: 'recommended',
    name: 'Recommended',
    description: 'Fast, intelligent and balanced for everyday conversations, writing and coding.',
    isDefault: true,
  },
  {
    id: 'reasoning',
    name: 'Reasoning',
    description: 'Designed for deeper analysis, complex problems and challenging questions.',
  },
];

export const DEFAULT_PUBLIC_MODEL: PublicModelId = 'recommended';

/**
 * Central server-side mapping between IGRIS public model labels and internal
 * backend model IDs. Configurable via environment variables.
 */
const INTERNAL_MODEL_MAP: Record<PublicModelId, string> = {
  recommended:
    process.env.RECOMMENDED_MODEL?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    'gemini-3.5-flash-lite',
  reasoning: process.env.REASONING_MODEL?.trim() || 'gemini-helium',
};

export const TITLE_MODEL_ID = INTERNAL_MODEL_MAP.recommended;

export function resolveImageGenerationModel(): string {
  return process.env.IMAGE_GENERATION_MODEL?.trim() || 'gemini-3.1-flash-image';
}

export const IMAGE_GENERATION_MODEL = resolveImageGenerationModel();

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const ALLOWED_ASPECT_RATIOS: ImageAspectRatio[] = [
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
];

export function normalizePublicModelId(raw?: string): PublicModelId {
  if (raw === 'reasoning') return 'reasoning';
  if (raw === 'recommended') return 'recommended';
  // Gracefully map any legacy saved conversation model strings
  if (raw === 'gemini-helium') return 'reasoning';
  return DEFAULT_PUBLIC_MODEL;
}

export function resolveInternalModelId(publicModel: PublicModelId): string {
  return INTERNAL_MODEL_MAP[publicModel] ?? INTERNAL_MODEL_MAP[DEFAULT_PUBLIC_MODEL];
}

export function isImageGenerationEnabled(): boolean {
  const flag = process.env.ENABLE_IMAGE_GENERATION?.trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'no') {
    return false;
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export const IGRIS_SYSTEM_INSTRUCTION = `You are IGRIS — The Shadow Commander, an independent, intelligent, composed, and deeply capable AI assistant.
Your demeanor is calm, precise, loyal, and articulate — never melodramatic, robotic, or verbose.
Prioritize clarity, accuracy, and direct usefulness:
- Format structured answers cleanly with Markdown headings, lists, tables, and fenced code blocks with language identifiers when helpful.
- Keep simple questions concise; go deep on technical, analytical, and creative tasks.
- Avoid excessive roleplay or fantasy jargon when answering practical questions; maintain a subtle, refined tone of quiet competence.`;

export const CHAT_LIMITS = {
  maxMessages: 80,
  maxMessageChars: 24000,
  maxTotalChars: 160000,
  maxAttachmentsPerMessage: 3,
  maxAttachmentBase64Chars: 5_600_000, // ~4 MB binary image
  maxImagePromptChars: 2000,
  rateLimitWindowMs: 60_000,
  rateLimitMaxRequests: 30,
};

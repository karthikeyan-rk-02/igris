import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error('API key is not configured on the server.');
    (err as Error & { code?: string }).code = 'NOT_CONFIGURED';
    throw err;
  }

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }

  return cachedClient;
}

export interface ClassifiedApiError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

/**
 * Classifies upstream AI errors into clean, provider-neutral messages without
 * leaking API keys, internal model IDs, or stack traces to clients.
 */
export function classifyGeminiError(error: unknown): ClassifiedApiError {
  const errObj = (error ?? {}) as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    message?: string;
    name?: string;
  };

  if (errObj.name === 'AbortError') {
    return {
      status: 499,
      code: 'ABORTED',
      message: 'Response generation was stopped.',
      retryable: true,
    };
  }

  if (errObj.code === 'NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'NOT_CONFIGURED',
      message:
        'The AI service is not configured on the server yet. Add your server API key in Settings > Secrets and try again.',
      retryable: false,
    };
  }

  const rawMsg = typeof errObj.message === 'string' ? errObj.message : '';
  const status = typeof errObj.status === 'number'
    ? errObj.status
    : typeof errObj.statusCode === 'number'
      ? errObj.statusCode
      : typeof errObj.code === 'number'
        ? errObj.code
        : 0;

  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(rawMsg)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        'Request quota or rate limit reached. Wait a moment and retry, or switch to Recommended mode.',
      retryable: true,
    };
  }

  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
    return {
      status: 403,
      code: 'INVALID_KEY',
      message:
        'The configured server API key was rejected or lacks permission. Please verify your key in Settings > Secrets.',
      retryable: false,
    };
  }

  if (status === 404 || /NOT_FOUND/i.test(rawMsg)) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message:
        'The selected IGRIS model is temporarily unavailable. Switch models and try again.',
      retryable: false,
    };
  }

  if (status === 400 || /INVALID_ARGUMENT/i.test(rawMsg)) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message: 'The request could not be processed. Try shortening your prompt or using a different image.',
      retryable: false,
    };
  }

  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(rawMsg)) {
    return {
      status: 502,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the AI service due to a network error. Please try again.',
      retryable: true,
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'An unexpected error occurred while generating a response. Please try again.',
    retryable: true,
  };
}

/**
 * Classifies image-generation API errors into specific, actionable categories
 * without exposing API keys, secrets, or raw stack traces.
 */
export function classifyImageGenerationError(error: unknown): ClassifiedApiError {
  const errObj = (error ?? {}) as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    message?: string;
    name?: string;
  };

  if (errObj.name === 'AbortError') {
    return {
      status: 499,
      code: 'ABORTED',
      message: 'Image generation was canceled.',
      retryable: true,
    };
  }

  if (errObj.code === 'NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'AUTH_ERROR',
      message:
        'Image generation is unavailable because the server API key is not configured. Configure GEMINI_API_KEY in Settings > Secrets.',
      retryable: false,
    };
  }

  const rawMsg = typeof errObj.message === 'string' ? errObj.message : '';
  const status = typeof errObj.status === 'number'
    ? errObj.status
    : typeof errObj.statusCode === 'number'
      ? errObj.statusCode
      : typeof errObj.code === 'number'
        ? errObj.code
        : 0;

  // Distinguish authentication / permission failures
  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|UNAUTHENTICATED|PERMISSION_DENIED|invalid api key/i.test(rawMsg)
  ) {
    return {
      status: status === 401 ? 401 : 403,
      code: 'AUTH_ERROR',
      message:
        'Authentication failed: the configured server API key was rejected or lacks permission to generate images. Verify your key in Settings > Secrets.',
      retryable: false,
    };
  }

  // Distinguish quota / free-tier limit: 0 billing errors from temporary rate limits
  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(rawMsg)) {
    const isFreeTierZero = /limit:\s*0\b|free[\s_-]?tier/i.test(rawMsg);
    return {
      status: 429,
      code: isFreeTierZero ? 'QUOTA_BILLING_REQUIRED' : 'QUOTA_EXCEEDED',
      message: isFreeTierZero
        ? 'Image generation quota is 0 on the current Free Tier API key. This image model requires a billing-enabled API key in Settings > Secrets.'
        : 'Image generation quota or rate limit was exceeded. Please wait a moment and try again.',
      retryable: !isFreeTierZero,
    };
  }

  // Distinguish unsupported / unavailable model errors
  if (
    status === 404 ||
    /NOT_FOUND|model.*not found|not supported for|unsupported model/i.test(rawMsg)
  ) {
    return {
      status: 404,
      code: 'UNSUPPORTED_MODEL',
      message:
        'The configured image-generation model is unavailable or not supported by this API endpoint. Check IMAGE_GENERATION_MODEL in your server environment.',
      retryable: false,
    };
  }

  // Distinguish safety / policy / invalid prompt errors
  if (status === 400 || /INVALID_ARGUMENT|PROHIBITED_CONTENT|SAFETY|blocked/i.test(rawMsg)) {
    const isSafety = /PROHIBITED_CONTENT|SAFETY|blocked/i.test(rawMsg);
    return {
      status: 400,
      code: isSafety ? 'CONTENT_BLOCKED' : 'INVALID_REQUEST',
      message: isSafety
        ? 'That image prompt was blocked by content safety policies. Please revise the description and try again.'
        : 'The image generation request was rejected as invalid. Try simplifying your prompt or choosing a different aspect ratio.',
      retryable: false,
    };
  }

  // Distinguish network / timeout failures
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network|socket hang up/i.test(rawMsg)) {
    return {
      status: 502,
      code: 'NETWORK_ERROR',
      message:
        'A network error occurred while reaching the image-generation service. Check your connection and retry.',
      retryable: true,
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Image generation failed due to an unexpected upstream error. Please try again.',
    retryable: true,
  };
}


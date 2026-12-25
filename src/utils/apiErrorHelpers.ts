export interface ParsedApiError {
  code: string;
  message: string;
  retryable: boolean;
}

export function parseNonStreamChatError(params: {
  status: number;
  contentType: string;
  rawBody: string;
}): ParsedApiError {
  const { status, contentType, rawBody } = params;
  const lowerType = (contentType || '').toLowerCase();
  const trimmedBody = (rawBody || '').trim();

  let code = `HTTP_${status}`;
  let retryable = status >= 500 || status === 429 || status === 408;
  let parsedMessage: string | null = null;

  if (trimmedBody) {
    try {
      const payload = JSON.parse(trimmedBody) as {
        message?: unknown;
        code?: unknown;
        retryable?: unknown;
        error?: unknown;
      };
      if (typeof payload.message === 'string' && payload.message.trim()) {
        parsedMessage = payload.message.trim();
      } else if (typeof payload.error === 'string' && payload.error.trim()) {
        parsedMessage = payload.error.trim();
      } else if (
        payload.error &&
        typeof payload.error === 'object' &&
        typeof (payload.error as { message?: unknown }).message === 'string'
      ) {
        const nested = (payload.error as { message: string }).message.trim();
        if (nested) parsedMessage = nested;
      }
      if (typeof payload.code === 'string' && payload.code.trim()) {
        code = payload.code.trim();
      }
      if (typeof payload.retryable === 'boolean') {
        retryable = payload.retryable;
      }
    } catch {
      // Non-JSON response body (HTML, plain text, proxy page, etc.)
    }
  }

  if (
    parsedMessage &&
    !(
      (status === 404 || status === 405) &&
      code !== 'MODEL_NOT_FOUND' &&
      (code === 'NOT_FOUND' || /page could not be found|api endpoint not found/i.test(parsedMessage))
    )
  ) {
    return { code, message: parsedMessage, retryable };
  }

  if (status === 401 || status === 403) {
    return {
      code,
      message: `Session or server authorization failed (HTTP ${status}). Refresh the page and try again.`,
      retryable: false,
    };
  }

  if (status === 404 || status === 405) {
    return {
      code,
      message: `The chat backend endpoint (/api/chat) was not found (HTTP ${status}). Make sure the backend API routes are deployed and reload the page.`,
      retryable: false,
    };
  }

  if (status === 413) {
    return {
      code,
      message: 'Your message or attached image is too large. Try shortening your prompt or using a smaller image.',
      retryable: false,
    };
  }

  if (status === 429) {
    return {
      code,
      message: 'Too many requests right now. Please wait a moment and try again.',
      retryable: true,
    };
  }

  if (status === 502 || status === 503 || status === 504 || status === 408) {
    return {
      code,
      message: `The server is temporarily unavailable or timed out (HTTP ${status}). Please try again in a moment.`,
      retryable: true,
    };
  }

  if (status >= 200 && status < 300 && lowerType.includes('text/html')) {
    return {
      code: 'UNEXPECTED_HTML',
      message: 'The chat request returned a web page instead of a live AI stream. Refresh the page and verify the backend server is reachable.',
      retryable: true,
    };
  }

  return {
    code,
    message:
      status > 0
        ? `Unable to generate a response right now (HTTP ${status}). Please try again.`
        : 'Unable to generate a response right now. Please try again.',
    retryable,
  };
}

export function extractSseDataLines(chunk: string): string[] {
  return chunk
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
}

/**
 * Resolves an API endpoint path against an optional configured backend base URL.
 * Defaults to same-origin relative URLs (/api/*) and ignores non-http(s) values.
 */
export function resolveApiUrl(endpointPath: string, configuredBaseUrl?: string): string {
  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const rawBase = (configuredBaseUrl ?? '').trim().replace(/\/+$/, '');
  if (!rawBase) {
    return normalizedPath;
  }
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return normalizedPath;
    }
    const cleanBase = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
    return `${cleanBase}${normalizedPath}`;
  } catch {
    return normalizedPath;
  }
}

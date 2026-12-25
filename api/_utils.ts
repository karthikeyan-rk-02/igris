import type { IncomingMessage, ServerResponse } from 'http';

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

export interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (payload: unknown) => void;
}

export const MAX_JSON_BODY_BYTES = 16 * 1024 * 1024; // 16 MB (matches Express server.ts)

export function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function ensureMethod(
  req: IncomingMessage,
  res: ServerResponse,
  allowedMethod: 'GET' | 'POST'
): boolean {
  if (req.method === allowedMethod) {
    return true;
  }
  res.setHeader('Allow', allowedMethod);
  sendJson(res, 405, {
    code: 'METHOD_NOT_ALLOWED',
    message: `Method ${req.method || 'UNKNOWN'} not allowed. Use ${allowedMethod}.`,
    retryable: false,
  });
  return false;
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0 && forwarded[0].trim()) {
    return forwarded[0].split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export type ParseBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; status: number; code: string; message: string };

/**
 * Safely reads and parses a JSON request body across both pre-parsed runtimes
 * (e.g., Vercel Node functions) and raw IncomingMessage streams.
 */
export async function readJsonBody(req: ApiRequest): Promise<ParseBodyResult> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_JSON_BODY_BYTES) {
        return {
          ok: false,
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload is too large. Try using smaller images.',
        };
      }
      if (!req.body.trim()) {
        return { ok: true, body: {} };
      }
      try {
        return { ok: true, body: JSON.parse(req.body) };
      } catch {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_JSON',
          message: 'Invalid JSON request body.',
        };
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_JSON_BODY_BYTES) {
        return {
          ok: false,
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload is too large. Try using smaller images.',
        };
      }
      try {
        return { ok: true, body: JSON.parse(req.body.toString('utf8')) };
      } catch {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_JSON',
          message: 'Invalid JSON request body.',
        };
      }
    }
    return { ok: true, body: req.body };
  }

  return new Promise<ParseBodyResult>((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        settled = true;
        resolve({
          ok: false,
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload is too large. Try using smaller images.',
        });
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({ ok: true, body: {} });
        return;
      }
      try {
        resolve({ ok: true, body: JSON.parse(raw) });
      } catch {
        resolve({
          ok: false,
          status: 400,
          code: 'INVALID_JSON',
          message: 'Invalid JSON request body.',
        });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        status: 400,
        code: 'INVALID_JSON',
        message: 'Failed to read request body.',
      });
    });
  });
}

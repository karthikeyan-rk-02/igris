import { DEFAULT_PUBLIC_MODEL, isImageGenerationEnabled } from '../server/config.ts';
import { isGeminiConfigured } from '../server/gemini.ts';
import { type ApiRequest, type ApiResponse, ensureMethod, sendJson, setSecurityHeaders } from './_utils.ts';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  setSecurityHeaders(res);
  if (!ensureMethod(req, res, 'GET')) return;

  sendJson(res, 200, {
    status: 'ok',
    configured: isGeminiConfigured(),
    imageGenerationAvailable: isImageGenerationEnabled(),
    defaultModel: DEFAULT_PUBLIC_MODEL,
  });
}

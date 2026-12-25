import { DEFAULT_PUBLIC_MODEL, isImageGenerationEnabled, PUBLIC_MODELS } from '../server/config.ts';
import { isGeminiConfigured } from '../server/gemini.ts';
import { type ApiRequest, type ApiResponse, ensureMethod, sendJson, setSecurityHeaders } from './_utils.ts';

// Returns ONLY IGRIS-branded public model names (never internal provider IDs)
export default function handler(req: ApiRequest, res: ApiResponse): void {
  setSecurityHeaders(res);
  if (!ensureMethod(req, res, 'GET')) return;

  sendJson(res, 200, {
    configured: isGeminiConfigured(),
    imageGenerationAvailable: isImageGenerationEnabled(),
    defaultModel: DEFAULT_PUBLIC_MODEL,
    models: PUBLIC_MODELS,
  });
}

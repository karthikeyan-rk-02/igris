import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackTitle,
  buildInteractionsInput,
  extractGeneratedImageFromInteraction,
  parseDataUrlImage,
  sanitizeTitleOutput,
  validateChatPayload,
  validateImageGeneratePayload,
  validateTitlePayload,
} from './validation.ts';
import {
  resolveImageGenerationModel,
  resolveInternalModelId,
  normalizePublicModelId,
} from './config.ts';
import { classifyImageGenerationError } from './gemini.ts';
import { SlidingWindowRateLimiter } from './rateLimiter.ts';

test('model mapping resolves public Recommended/Reasoning names to internal model IDs', () => {
  assert.equal(normalizePublicModelId('recommended'), 'recommended');
  assert.equal(normalizePublicModelId('reasoning'), 'reasoning');
  assert.equal(normalizePublicModelId('gemini-helium'), 'reasoning');
  assert.equal(normalizePublicModelId('unknown-model'), 'recommended');
  assert.equal(resolveInternalModelId('recommended'), 'gemini-3.5-flash-lite');
  assert.equal(resolveInternalModelId('reasoning'), 'gemini-helium');
});

test('validateChatPayload accepts valid multi-turn payload and normalizes public model', () => {
  const result = validateChatPayload({
    model: 'reasoning',
    messages: [
      { role: 'user', content: 'Hello Igris' },
      { role: 'assistant', content: 'How may I assist you?' },
      { role: 'user', content: 'Analyze this tradeoff.' },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.data?.publicModel, 'reasoning');
  assert.equal(result.data?.messages.length, 3);
});

test('validateChatPayload defaults unknown model to recommended', () => {
  const result = validateChatPayload({
    model: 'fake-model-999',
    messages: [{ role: 'user', content: 'Hi' }],
  });
  assert.equal(result.ok, true);
  assert.equal(result.data?.publicModel, 'recommended');
});

test('validateChatPayload rejects empty messages, invalid roles, or trailing assistant message', () => {
  assert.equal(validateChatPayload({ messages: [] }).ok, false);
  assert.equal(validateChatPayload({ messages: [{ role: 'system', content: 'hack' }] }).ok, false);
  assert.equal(
    validateChatPayload({ messages: [{ role: 'assistant', content: 'hi' }] }).ok,
    false
  );
  assert.equal(validateChatPayload(null).ok, false);
});

test('parseDataUrlImage validates safe image MIME types and rejects invalid URLs', () => {
  const pngDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const parsed = parseDataUrlImage(pngDataUrl, 'image/png');
  assert.ok(parsed);
  assert.equal(parsed.mimeType, 'image/png');
  assert.equal(parsed.data, 'iVBORw0KGgo=');
  assert.equal(parseDataUrlImage('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(parseDataUrlImage('javascript:alert(1)'), null);
  assert.equal(parseDataUrlImage(pngDataUrl, 'image/jpeg'), null);
});

test('validateChatPayload accepts valid user image attachments and rejects assistant attachments', () => {
  const okRes = validateChatPayload({
    model: 'recommended',
    messages: [
      {
        role: 'user',
        content: '',
        attachments: [
          { mimeType: 'image/png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
        ],
      },
    ],
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data?.messages[0].attachments?.length, 1);

  const badRes = validateChatPayload({
    model: 'recommended',
    messages: [
      {
        role: 'assistant',
        content: 'test',
        attachments: [{ mimeType: 'image/png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }],
      },
      { role: 'user', content: 'hi' },
    ],
  });
  assert.equal(badRes.ok, false);
});

test('validateImageGeneratePayload validates prompt and aspect ratio', () => {
  assert.equal(validateImageGeneratePayload({ prompt: '  ' }).ok, false);
  const ok = validateImageGeneratePayload({
    prompt: 'A crimson knight in snow',
    aspectRatio: '16:9',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.data?.aspectRatio, '16:9');
  const fallback = validateImageGeneratePayload({ prompt: 'Sword', aspectRatio: '99:1' });
  assert.equal(fallback.data?.aspectRatio, '1:1');
});

test('buildInteractionsInput formats single, multimodal, and multi-turn payloads', () => {
  const single = buildInteractionsInput([{ role: 'user', content: 'Hello' }]);
  assert.equal(single, 'Hello');

  const multiModal = buildInteractionsInput([
    {
      role: 'user',
      content: 'Describe this',
      attachments: [{ mimeType: 'image/png', data: 'AAAA' }],
    },
  ]);
  assert.ok(Array.isArray(multiModal));
  assert.deepEqual(multiModal[0], { type: 'image', mime_type: 'image/png', data: 'AAAA' });

  const multi = buildInteractionsInput([
    { role: 'user', content: 'My name is Jinwoo.' },
    { role: 'assistant', content: 'Understood.' },
    { role: 'user', content: 'What is my name?' },
  ]);
  assert.ok(Array.isArray(multi));
  assert.equal(multi.length, 3);
});

test('validateTitlePayload and sanitizeTitleOutput clean up titles safely', () => {
  assert.equal(validateTitlePayload({ prompt: '  ' }).ok, false);
  assert.equal(validateTitlePayload({ prompt: 'Learn Rust ownership' }).ok, true);
  assert.equal(
    sanitizeTitleOutput('"Rust Ownership Guide."', 'Learn Rust ownership'),
    'Rust Ownership Guide'
  );
  assert.equal(
    buildFallbackTitle('Write a comprehensive TypeScript guide for beginners please'),
    'Write a comprehensive TypeScript guide for'
  );
});

test('SlidingWindowRateLimiter enforces per-window request cap and resets after expiry', () => {
  const limiter = new SlidingWindowRateLimiter(10_000, 2);
  assert.equal(limiter.check('1.2.3.4', 1000).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 2000).allowed, true);
  const blocked = limiter.check('1.2.3.4', 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(limiter.check('5.6.7.8', 3000).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 12_000).allowed, true);
});

test('extractGeneratedImageFromInteraction extracts image data and rejects text-only responses', () => {
  assert.equal(resolveImageGenerationModel(), 'gemini-3.1-flash-image');

  const direct = extractGeneratedImageFromInteraction({
    output_image: { mime_type: 'image/jpeg', data: 'QUJDRA==' },
  });
  assert.deepEqual(direct, { mimeType: 'image/jpeg', base64Data: 'QUJDRA==' });

  const fromSteps = extractGeneratedImageFromInteraction({
    steps: [
      {
        type: 'model_output',
        content: [
          { type: 'text', text: 'Here is your image' },
          { type: 'image', mime_type: 'image/png', data: 'iVBORw0KGgo=' },
        ],
      },
    ],
  });
  assert.deepEqual(fromSteps, { mimeType: 'image/png', base64Data: 'iVBORw0KGgo=' });

  const textOnly = extractGeneratedImageFromInteraction({
    output_text: 'I am a text-based assistant.',
    steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Sorry.' }] }],
  });
  assert.equal(textOnly, null);
});

test('classifyImageGenerationError distinguishes auth, free-tier quota, model, and network errors', () => {
  assert.equal(
    classifyImageGenerationError({ status: 403, message: 'PERMISSION_DENIED' }).code,
    'AUTH_ERROR'
  );
  assert.equal(
    classifyImageGenerationError({
      status: 429,
      message: 'Rate limit exceeded (limit: 0 input tokens per minute on Free Tier)',
    }).code,
    'QUOTA_BILLING_REQUIRED'
  );
  assert.equal(
    classifyImageGenerationError({ status: 429, message: 'RESOURCE_EXHAUSTED retry soon' }).code,
    'QUOTA_EXCEEDED'
  );
  assert.equal(
    classifyImageGenerationError({ status: 404, message: 'NOT_FOUND model unavailable' }).code,
    'UNSUPPORTED_MODEL'
  );
  assert.equal(
    classifyImageGenerationError({ message: 'fetch failed ENOTFOUND' }).code,
    'NETWORK_ERROR'
  );
});

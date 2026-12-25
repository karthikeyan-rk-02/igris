import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSseDataLines,
  parseNonStreamChatError,
  resolveApiUrl,
} from './apiErrorHelpers.ts';

test('parseNonStreamChatError reads standard and nested JSON errors', () => {
  const std = parseNonStreamChatError({
    status: 503,
    contentType: 'application/json',
    rawBody: JSON.stringify({ code: 'NOT_CONFIGURED', message: 'API key missing.', retryable: false }),
  });
  assert.equal(std.code, 'NOT_CONFIGURED');
  assert.equal(std.message, 'API key missing.');
  assert.equal(std.retryable, false);

  const nested = parseNonStreamChatError({
    status: 500,
    contentType: 'application/json',
    rawBody: JSON.stringify({ error: { message: 'Upstream exploded' } }),
  });
  assert.equal(nested.message, 'Upstream exploded');
  assert.equal(nested.retryable, true);
});

test('parseNonStreamChatError explains HTML, auth, 404, 413, and gateway timeout responses', () => {
  const html200 = parseNonStreamChatError({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    rawBody: '<!doctype html><html></html>',
  });
  assert.equal(html200.code, 'UNEXPECTED_HTML');
  assert.match(html200.message, /web page instead of a live AI stream/i);

  const auth401 = parseNonStreamChatError({
    status: 401,
    contentType: 'text/html',
    rawBody: 'Unauthorized',
  });
  assert.match(auth401.message, /HTTP 401/);
  assert.equal(auth401.retryable, false);

  const notFound = parseNonStreamChatError({
    status: 404,
    contentType: 'text/html',
    rawBody: 'Not found',
  });
  assert.match(notFound.message, /\/api\/chat/);

  const hostNotFoundJson = parseNonStreamChatError({
    status: 404,
    contentType: 'application/json',
    rawBody: JSON.stringify({ code: 'NOT_FOUND', message: 'The page could not be found.' }),
  });
  assert.match(hostNotFoundJson.message, /\/api\/chat/);
  assert.equal(hostNotFoundJson.retryable, false);

  const modelNotFound = parseNonStreamChatError({
    status: 404,
    contentType: 'application/json',
    rawBody: JSON.stringify({
      code: 'MODEL_NOT_FOUND',
      message: 'The selected IGRIS model is temporarily unavailable.',
      retryable: false,
    }),
  });
  assert.equal(modelNotFound.code, 'MODEL_NOT_FOUND');
  assert.match(modelNotFound.message, /model is temporarily unavailable/i);

  const timeout = parseNonStreamChatError({
    status: 504,
    contentType: 'text/html',
    rawBody: '<html>504 Gateway Timeout</html>',
  });
  assert.match(timeout.message, /timed out \(HTTP 504\)/i);
  assert.equal(timeout.retryable, true);
});

test('extractSseDataLines handles CRLF, LF, comments, and ignores empty lines', () => {
  const lines = extractSseDataLines(': keepalive\r\ndata: {"type":"delta","text":"hi"}\r\n');
  assert.deepEqual(lines, ['{"type":"delta","text":"hi"}']);
});

test('resolveApiUrl defaults to relative paths and ignores unsafe schemes', () => {
  assert.equal(resolveApiUrl('/api/chat'), '/api/chat');
  assert.equal(resolveApiUrl('api/chat', '   '), '/api/chat');
  assert.equal(resolveApiUrl('/api/chat', 'https://api.example.com/'), 'https://api.example.com/api/chat');
  assert.equal(resolveApiUrl('/api/chat', 'https://api.example.com'), 'https://api.example.com/api/chat');
  assert.equal(resolveApiUrl('/api/chat', 'javascript:alert(1)'), '/api/chat');
  assert.equal(resolveApiUrl('/api/chat', 'not-a-url'), '/api/chat');
});


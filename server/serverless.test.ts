import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import healthHandler from '../api/health.ts';
import modelsHandler from '../api/models.ts';
import chatHandler from '../api/chat.ts';
import { readJsonBody, type ApiRequest, type ApiResponse } from '../api/_utils.ts';

function createMockReq(method: string, body?: unknown, headers: Record<string, string> = {}): ApiRequest {
  const stream = Readable.from([]) as ApiRequest;
  stream.method = method;
  stream.headers = headers;
  if (body !== undefined) {
    stream.body = body;
  }
  return stream;
}

function createMockRes() {
  const headers = new Map<string, string>();
  let body = '';
  let statusCode = 200;
  let writableEnded = false;
  const listeners = new Map<string, Array<() => void>>();

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(val: number) {
      statusCode = val;
    },
    get writableEnded() {
      return writableEnded;
    },
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), String(value));
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    flushHeaders() {},
    write(chunk: string) {
      body += chunk;
      return true;
    },
    end(chunk?: string) {
      if (chunk) body += chunk;
      writableEnded = true;
    },
    on(event: string, cb: () => void) {
      const list = listeners.get(event) ?? [];
      list.push(cb);
      listeners.set(event, list);
      return this;
    },
  } as unknown as ApiResponse;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
  };
}

test('vercel.json is valid JSON and excludes /api/* from SPA fallback rewrites', () => {
  const raw = fs.readFileSync('vercel.json', 'utf8');
  const config = JSON.parse(raw) as {
    buildCommand: string;
    outputDirectory: string;
    rewrites: Array<{ source: string; destination: string }>;
    functions: Record<string, { maxDuration: number }>;
  };

  assert.equal(config.buildCommand, 'vite build');
  assert.equal(config.outputDirectory, 'dist');
  assert.ok(config.functions['api/chat.ts'].maxDuration >= 30);

  const spaRewrite = config.rewrites.find((r) => r.destination === '/index.html');
  assert.ok(spaRewrite, 'SPA rewrite should exist');
  const spaRegex = new RegExp(`^${spaRewrite.source}$`);
  assert.equal(spaRegex.test('/api/chat'), false);
  assert.equal(spaRegex.test('/api/models'), false);
  assert.equal(spaRegex.test('/settings'), true);
});

test('serverless health and models endpoints return branded options without internal IDs', () => {
  const healthRes = createMockRes();
  healthHandler(createMockReq('GET'), healthRes.res);
  assert.equal(healthRes.getStatus(), 200);
  const healthJson = JSON.parse(healthRes.getBody()) as { status: string; defaultModel: string };
  assert.equal(healthJson.status, 'ok');
  assert.equal(healthJson.defaultModel, 'recommended');
  assert.equal(healthRes.getHeader('x-content-type-options'), 'nosniff');

  const modelsRes = createMockRes();
  modelsHandler(createMockReq('GET'), modelsRes.res);
  assert.equal(modelsRes.getStatus(), 200);
  const rawModels = modelsRes.getBody();
  assert.doesNotMatch(rawModels, /gemini-3\.5-flash-lite|gemini-helium/);
  const modelsJson = JSON.parse(rawModels) as { models: Array<{ id: string; name: string }> };
  assert.deepEqual(
    modelsJson.models.map((m) => m.id),
    ['recommended', 'reasoning']
  );
});

test('serverless endpoints enforce HTTP methods and payload validation', async () => {
  const wrongMethod = createMockRes();
  await chatHandler(createMockReq('GET'), wrongMethod.res);
  assert.equal(wrongMethod.getStatus(), 405);
  assert.equal(wrongMethod.getHeader('allow'), 'POST');

  const badBody = createMockRes();
  await chatHandler(createMockReq('POST', { model: 'recommended', messages: [] }), badBody.res);
  assert.equal(badBody.getStatus(), 400);
  assert.equal(JSON.parse(badBody.getBody()).code, 'INVALID_REQUEST');
});

test('readJsonBody parses pre-parsed strings, invalid JSON, and raw streams', async () => {
  const parsed = await readJsonBody(createMockReq('POST', '{"prompt":"hello"}'));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.body, { prompt: 'hello' });
  }

  const invalid = await readJsonBody(createMockReq('POST', '{not-json'));
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.status, 400);
  }

  const rawReq = Readable.from([Buffer.from('{"ok":true}')]) as ApiRequest;
  rawReq.method = 'POST';
  rawReq.headers = {};
  const fromStream = await readJsonBody(rawReq);
  assert.equal(fromStream.ok, true);
  if (fromStream.ok) {
    assert.deepEqual(fromStream.body, { ok: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countTotalMessages,
  deriveQuickTitle,
  filterConversations,
  groupConversationsByDate,
  isSafeHref,
} from './chatHelpers.ts';
import type { Conversation } from '../types/chat.ts';

function makeConv(id: string, title: string, updatedAt: number, contents: string[] = []): Conversation {
  return {
    id,
    title,
    model: 'recommended',
    createdAt: updatedAt,
    updatedAt,
    messages: contents.map((content, idx) => ({
      id: `${id}_m${idx}`,
      role: idx % 2 === 0 ? 'user' : 'assistant',
      content,
      createdAt: updatedAt + idx,
    })),
  };
}

test('groupConversationsByDate buckets items chronologically', () => {
  const now = new Date(2026, 11, 25, 14, 0, 0);
  const todayTs = new Date(2026, 11, 25, 9, 0, 0).getTime();
  const yesterdayTs = new Date(2026, 11, 24, 18, 0, 0).getTime();
  const weekTs = new Date(2026, 11, 21, 10, 0, 0).getTime();
  const monthTs = new Date(2026, 11, 1, 10, 0, 0).getTime();
  const oldTs = new Date(2026, 9, 1, 10, 0, 0).getTime();

  const groups = groupConversationsByDate(
    [
      makeConv('c5', 'Old', oldTs),
      makeConv('c2', 'Yesterday', yesterdayTs),
      makeConv('c4', 'Month', monthTs),
      makeConv('c1', 'Today', todayTs),
      makeConv('c3', 'Week', weekTs),
    ],
    now
  );

  assert.deepEqual(
    groups.map((g) => g.label),
    ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older']
  );
  assert.equal(groups[0].conversations[0].id, 'c1');
});

test('filterConversations searches titles and message contents case-insensitively', () => {
  const items = [
    makeConv('1', 'TypeScript tips', 300, ['Explain generics in TS']),
    makeConv('2', 'Workout plan', 200, ['Build a 4-day strength split']),
  ];
  assert.equal(filterConversations(items, 'generics').length, 1);
  assert.equal(filterConversations(items, 'generics')[0].id, '1');
  assert.equal(filterConversations(items, 'WORKOUT').length, 1);
  assert.equal(filterConversations(items, '').length, 2);
});

test('deriveQuickTitle truncates gracefully and handles empty input', () => {
  assert.equal(deriveQuickTitle('   '), 'New chat');
  assert.equal(deriveQuickTitle('Explain React hooks'), 'Explain React hooks');
  const long = deriveQuickTitle('Build a complete production-ready Progressive Web App with offline caching');
  assert.ok(long.endsWith('...'));
  assert.ok(long.length <= 42);
});

test('isSafeHref allows http, https, mailto, relative and blocks javascript/data URLs', () => {
  assert.equal(isSafeHref('https://example.com'), true);
  assert.equal(isSafeHref('http://localhost:3000'), true);
  assert.equal(isSafeHref('mailto:test@example.com'), true);
  assert.equal(isSafeHref('/settings'), true);
  assert.equal(isSafeHref('#section'), true);
  assert.equal(isSafeHref('javascript:alert(1)'), false);
  assert.equal(isSafeHref('data:text/html,<script>alert(1)</script>'), false);
});

test('countTotalMessages sums across conversations', () => {
  const total = countTotalMessages([
    makeConv('1', 'A', 1, ['hi', 'hello']),
    makeConv('2', 'B', 2, ['yo']),
  ]);
  assert.equal(total, 3);
});

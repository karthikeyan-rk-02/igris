import type { Conversation, ConversationGroup } from '../types/chat.ts';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function sortConversations(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function filterConversations(
  conversations: Conversation[],
  query: string
): Conversation[] {
  const trimmed = query.trim().toLowerCase();
  const sorted = sortConversations(conversations);
  if (!trimmed) return sorted;

  return sorted.filter((conv) => {
    if (conv.title.toLowerCase().includes(trimmed)) return true;
    return conv.messages.some((msg) => msg.content.toLowerCase().includes(trimmed));
  });
}

export function groupConversationsByDate(
  conversations: Conversation[],
  now = new Date()
): ConversationGroup[] {
  const sorted = sortConversations(conversations);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 86_400_000;
  const startOfYesterday = startOfToday - oneDay;
  const startOf7Days = startOfToday - 7 * oneDay;
  const startOf30Days = startOfToday - 30 * oneDay;

  const buckets = new Map<string, Conversation[]>([
    ['Today', []],
    ['Yesterday', []],
    ['Previous 7 days', []],
    ['Previous 30 days', []],
    ['Older', []],
  ]);

  for (const conv of sorted) {
    const ts = conv.updatedAt;
    if (ts >= startOfToday) {
      buckets.get('Today')!.push(conv);
    } else if (ts >= startOfYesterday) {
      buckets.get('Yesterday')!.push(conv);
    } else if (ts >= startOf7Days) {
      buckets.get('Previous 7 days')!.push(conv);
    } else if (ts >= startOf30Days) {
      buckets.get('Previous 30 days')!.push(conv);
    } else {
      buckets.get('Older')!.push(conv);
    }
  }

  const groups: ConversationGroup[] = [];
  for (const [label, list] of buckets.entries()) {
    if (list.length > 0) {
      groups.push({ label, conversations: list });
    }
  }
  return groups;
}

export function formatMessageTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function deriveQuickTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  if (cleaned.length <= 42) return cleaned;
  return `${cleaned.slice(0, 39).trimEnd()}...`;
}

export function isSafeHref(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function countTotalMessages(conversations: Conversation[]): number {
  return conversations.reduce((sum, conv) => sum + conv.messages.length, 0);
}

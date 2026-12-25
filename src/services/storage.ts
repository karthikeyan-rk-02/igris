import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, Conversation, PublicModelId } from '../types/chat.ts';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultModel: 'recommended',
  sendOnEnter: true,
  showTimestamps: false,
  reducedMotion: false,
  compactMessages: false,
};

function normalizeModel(raw: unknown): PublicModelId {
  if (raw === 'reasoning' || raw === 'gemini-helium') return 'reasoning';
  return 'recommended';
}

export interface ConversationRepository {
  getAllConversations(): Promise<Conversation[]>;
  saveConversation(conversation: Conversation): Promise<void>;
  deleteConversation(id: string): Promise<void>;
  clearAllConversations(): Promise<void>;
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;
  getDraft(conversationId: string): Promise<string>;
  saveDraft(conversationId: string, text: string): Promise<void>;
  clearDraft(conversationId: string): Promise<void>;
  getActiveConversationId(): Promise<string | null>;
  setActiveConversationId(id: string | null): Promise<void>;
}

interface IgrisDBSchema extends DBSchema {
  conversations: {
    key: string;
    value: Conversation;
    indexes: { 'by-updatedAt': number };
  };
  kv: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'igris-shadow-db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'settings';
const ACTIVE_ID_KEY = 'activeConversationId';
const DRAFT_PREFIX = 'draft:';

class IndexedDbRepository implements ConversationRepository {
  private dbPromise: Promise<IDBPDatabase<IgrisDBSchema>> | null = null;
  private memoryConversations = new Map<string, Conversation>();
  private memoryKv = new Map<string, unknown>();

  private async getDb(): Promise<IDBPDatabase<IgrisDBSchema> | null> {
    if (typeof indexedDB === 'undefined') return null;
    if (!this.dbPromise) {
      this.dbPromise = openDB<IgrisDBSchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('conversations')) {
            const store = db.createObjectStore('conversations', { keyPath: 'id' });
            store.createIndex('by-updatedAt', 'updatedAt');
          }
          if (!db.objectStoreNames.contains('kv')) {
            db.createObjectStore('kv');
          }
        },
      }).catch(() => null as unknown as IDBPDatabase<IgrisDBSchema>);
    }
    const db = await this.dbPromise;
    return db ?? null;
  }

  async getAllConversations(): Promise<Conversation[]> {
    const db = await this.getDb();
    const rawItems = db
      ? (await db.getAllFromIndex('conversations', 'by-updatedAt')).reverse()
      : [...this.memoryConversations.values()].sort((a, b) => b.updatedAt - a.updatedAt);

    // Gracefully normalize legacy stored model strings to IGRIS public IDs
    return rawItems.map((conv) => ({
      ...conv,
      model: normalizeModel(conv.model),
    }));
  }

  async saveConversation(conversation: Conversation): Promise<void> {
    this.memoryConversations.set(conversation.id, conversation);
    const db = await this.getDb();
    if (!db) return;
    await db.put('conversations', conversation);
  }

  async deleteConversation(id: string): Promise<void> {
    this.memoryConversations.delete(id);
    const db = await this.getDb();
    if (!db) return;
    await db.delete('conversations', id);
    await db.delete('kv', `${DRAFT_PREFIX}${id}`);
  }

  async clearAllConversations(): Promise<void> {
    this.memoryConversations.clear();
    const db = await this.getDb();
    if (!db) return;
    await db.clear('conversations');
    const keys = await db.getAllKeys('kv');
    for (const key of keys) {
      if (typeof key === 'string' && (key.startsWith(DRAFT_PREFIX) || key === ACTIVE_ID_KEY)) {
        await db.delete('kv', key);
      }
    }
  }

  async getSettings(): Promise<AppSettings> {
    const db = await this.getDb();
    let stored: Partial<AppSettings> | undefined;
    if (db) {
      stored = (await db.get('kv', SETTINGS_KEY)) as Partial<AppSettings> | undefined;
    } else {
      stored = this.memoryKv.get(SETTINGS_KEY) as Partial<AppSettings> | undefined;
    }
    return {
      ...DEFAULT_SETTINGS,
      ...(stored ?? {}),
      defaultModel: normalizeModel(stored?.defaultModel),
    };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    this.memoryKv.set(SETTINGS_KEY, settings);
    const db = await this.getDb();
    if (!db) return;
    await db.put('kv', settings, SETTINGS_KEY);
  }

  async getDraft(conversationId: string): Promise<string> {
    const key = `${DRAFT_PREFIX}${conversationId}`;
    const db = await this.getDb();
    if (!db) {
      return (this.memoryKv.get(key) as string) ?? '';
    }
    return ((await db.get('kv', key)) as string | undefined) ?? '';
  }

  async saveDraft(conversationId: string, text: string): Promise<void> {
    const key = `${DRAFT_PREFIX}${conversationId}`;
    this.memoryKv.set(key, text);
    const db = await this.getDb();
    if (!db) return;
    if (!text) {
      await db.delete('kv', key);
    } else {
      await db.put('kv', text, key);
    }
  }

  async clearDraft(conversationId: string): Promise<void> {
    await this.saveDraft(conversationId, '');
  }

  async getActiveConversationId(): Promise<string | null> {
    const db = await this.getDb();
    if (!db) {
      return (this.memoryKv.get(ACTIVE_ID_KEY) as string | null) ?? null;
    }
    return ((await db.get('kv', ACTIVE_ID_KEY)) as string | null | undefined) ?? null;
  }

  async setActiveConversationId(id: string | null): Promise<void> {
    this.memoryKv.set(ACTIVE_ID_KEY, id);
    const db = await this.getDb();
    if (!db) return;
    if (id) {
      await db.put('kv', id, ACTIVE_ID_KEY);
    } else {
      await db.delete('kv', ACTIVE_ID_KEY);
    }
  }
}

export const storageRepo: ConversationRepository = new IndexedDbRepository();

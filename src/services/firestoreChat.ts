import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { Conversation, Message, PublicModelId } from '../types/chat.ts';
import {
  formatFirestoreErrorWithContext,
  getConversationDocPath,
  getConversationsColPath,
  getMessageDocPath,
  getMessagesColPath,
  getUserDocPath,
  validateAuthUidMatch,
  type FirestoreOperation,
} from '../utils/firestoreDiagnostics.ts';
import type { UserProfileData } from '../utils/profileAvatar.ts';
import { auth, db, firebaseConfig } from './firebase.ts';

const MAX_CONVERSATIONS = 100;
const MAX_MESSAGES_PER_CONVERSATION = 300;
// Stay comfortably under Firestore's 1 MiB per-document ceiling
const MAX_INLINE_MEDIA_CHARS = 700_000;

export interface FirestoreScopedError extends Error {
  code?: string;
  operation: FirestoreOperation;
  path: string;
  expectedUid?: string;
  authUid?: string | null;
}

function createScopedError(
  error: unknown,
  operation: FirestoreOperation,
  path: string,
  expectedUid?: string
): FirestoreScopedError {
  const errObj = (error ?? {}) as { code?: string; message?: string };
  const authUid = auth.currentUser?.uid ?? null;
  const scoped = new Error(errObj.message || 'Firestore operation failed') as FirestoreScopedError;
  scoped.code = errObj.code;
  scoped.operation = operation;
  scoped.path = path;
  scoped.expectedUid = expectedUid;
  scoped.authUid = authUid;
  return scoped;
}

export function logFirestoreDiagnostic(
  error: unknown,
  operation: FirestoreOperation,
  path: string,
  expectedUid?: string
): void {
  const errObj = (error ?? {}) as { code?: string; message?: string };
  const authUid = auth.currentUser?.uid ?? null;
  if (errObj.code === 'permission-denied' || errObj.code === 'unauthenticated') {
    console.error('[IGRIS Firestore]', {
      code: errObj.code,
      message: errObj.message,
      projectId: firebaseConfig.projectId,
      operation,
      path,
      authSignedIn: Boolean(authUid),
      uidMatchesPath: Boolean(expectedUid && authUid && expectedUid === authUid),
    });
  }
}

async function assertAuthReadyForUid(
  uid: string,
  operation: FirestoreOperation,
  path: string
): Promise<void> {
  await auth.authStateReady();
  const check = validateAuthUidMatch(uid, auth.currentUser?.uid ?? null);
  if (!check.ok) {
    const err = createScopedError(
      { code: check.code, message: check.message },
      operation,
      path,
      uid
    );
    logFirestoreDiagnostic(err, operation, path, uid);
    throw err;
  }
}

function normalizeModel(raw: unknown): PublicModelId {
  if (raw === 'reasoning' || raw === 'gemini-helium') return 'reasoning';
  return 'recommended';
}

function userDocRef(uid: string) {
  return doc(db, 'users', uid);
}

function conversationsColRef(uid: string) {
  return collection(db, 'users', uid, 'conversations');
}

function conversationDocRef(uid: string, conversationId: string) {
  return doc(db, 'users', uid, 'conversations', conversationId);
}

function messagesColRef(uid: string, conversationId: string) {
  return collection(db, 'users', uid, 'conversations', conversationId, 'messages');
}

function messageDocRef(uid: string, conversationId: string, messageId: string) {
  return doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId);
}

/**
 * Strips undefined values and guards media blobs so every message fits safely
 * inside Firestore's 1 MiB document size limit. Never stores passwords.
 */
export function serializeMessageForFirestore(
  message: Message,
  uid: string
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: message.id,
    userId: uid,
    role: message.role,
    content: message.content || '',
    createdAt: typeof message.createdAt === 'number' ? message.createdAt : Date.now(),
  };

  if (message.model) payload.model = message.model;
  if (message.isImageRequest) payload.isImageRequest = true;
  if (message.imageAspectRatio) payload.imageAspectRatio = message.imageAspectRatio;
  if (message.error) {
    payload.error = {
      message: message.error.message,
      code: message.error.code,
      retryable: Boolean(message.error.retryable),
    };
  }

  let usedMediaChars = 0;

  if (message.generatedImage && message.generatedImage.dataUrl) {
    if (message.generatedImage.dataUrl.length <= MAX_INLINE_MEDIA_CHARS) {
      payload.generatedImage = {
        mimeType: message.generatedImage.mimeType,
        dataUrl: message.generatedImage.dataUrl,
        prompt: message.generatedImage.prompt,
        aspectRatio: message.generatedImage.aspectRatio,
      };
      usedMediaChars += message.generatedImage.dataUrl.length;
    } else {
      payload.content =
        message.content ||
        `[Generated image (${message.generatedImage.aspectRatio}) was too large to sync inline to Firestore. Download it directly from the generating device.]`;
    }
  }

  if (Array.isArray(message.attachments) && message.attachments.length > 0) {
    const safeAttachments = message.attachments.filter((att) => {
      if (!att.dataUrl) return false;
      if (usedMediaChars + att.dataUrl.length <= MAX_INLINE_MEDIA_CHARS) {
        usedMediaChars += att.dataUrl.length;
        return true;
      }
      return false;
    });
    if (safeAttachments.length > 0) {
      payload.attachments = safeAttachments.map((att) => ({
        id: att.id,
        name: att.name,
        mimeType: att.mimeType,
        dataUrl: att.dataUrl,
      }));
    }
  }

  return payload;
}

export function deserializeMessageDoc(data: Record<string, unknown>, id: string): Message {
  const msg: Message = {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    role: data.role === 'assistant' ? 'assistant' : 'user',
    content: typeof data.content === 'string' ? data.content : '',
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };

  if (typeof data.model === 'string') msg.model = data.model;
  if (data.isImageRequest === true) msg.isImageRequest = true;
  if (
    data.imageAspectRatio === '1:1' ||
    data.imageAspectRatio === '16:9' ||
    data.imageAspectRatio === '9:16' ||
    data.imageAspectRatio === '4:3' ||
    data.imageAspectRatio === '3:4'
  ) {
    msg.imageAspectRatio = data.imageAspectRatio;
  }
  if (data.error && typeof data.error === 'object') {
    const err = data.error as Record<string, unknown>;
    if (typeof err.message === 'string') {
      msg.error = {
        message: err.message,
        code: typeof err.code === 'string' ? err.code : 'ERROR',
        retryable: Boolean(err.retryable),
      };
    }
  }
  if (data.generatedImage && typeof data.generatedImage === 'object') {
    const img = data.generatedImage as Record<string, unknown>;
    if (typeof img.dataUrl === 'string' && typeof img.mimeType === 'string') {
      msg.generatedImage = {
        dataUrl: img.dataUrl,
        mimeType: img.mimeType,
        prompt: typeof img.prompt === 'string' ? img.prompt : '',
        aspectRatio:
          img.aspectRatio === '16:9' ||
          img.aspectRatio === '9:16' ||
          img.aspectRatio === '4:3' ||
          img.aspectRatio === '3:4'
            ? img.aspectRatio
            : '1:1',
      };
    }
  }
  if (Array.isArray(data.attachments)) {
    const valid = data.attachments
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .filter(
        (item) =>
          typeof item.id === 'string' &&
          typeof item.dataUrl === 'string' &&
          (item.mimeType === 'image/png' ||
            item.mimeType === 'image/jpeg' ||
            item.mimeType === 'image/webp')
      )
      .map((item) => ({
        id: item.id as string,
        name: typeof item.name === 'string' ? item.name : 'image',
        mimeType: item.mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
        dataUrl: item.dataUrl as string,
      }));
    if (valid.length > 0) {
      msg.attachments = valid;
    }
  }

  return msg;
}

/**
 * Deduplicates messages strictly by ID and sorts chronologically so real-time
 * snapshot updates never produce duplicate entries.
 */
export function mergeUniqueMessages(existing: Message[], incoming: Message[]): Message[] {
  const map = new Map<string, Message>();
  for (const m of existing) {
    map.set(m.id, m);
  }
  for (const m of incoming) {
    map.set(m.id, m);
  }
  return [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
}

function deserializeUserProfile(
  uid: string,
  data: Record<string, unknown> | undefined,
  fallbackUser?: User | null
): UserProfileData {
  return {
    uid,
    email: typeof data?.email === 'string' ? data.email : fallbackUser?.email || '',
    displayName:
      typeof data?.displayName === 'string' && data.displayName.trim()
        ? data.displayName
        : fallbackUser?.displayName ||
          (fallbackUser?.email ? fallbackUser.email.split('@')[0] : 'Commander'),
    photoURL: typeof data?.photoURL === 'string' ? data.photoURL : '',
    photoStoragePath: typeof data?.photoStoragePath === 'string' ? data.photoStoragePath : '',
    avatarCleared: data?.avatarCleared === true,
    updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

/**
 * Creates or refreshes the user profile metadata without overwriting custom
 * profile picture fields (photoURL, photoStoragePath, avatarCleared).
 */
export async function upsertUserProfile(user: User): Promise<void> {
  const path = getUserDocPath(user.uid);
  await assertAuthReadyForUid(user.uid, 'write', path);
  const ref = userDocRef(user.uid);
  const now = Date.now();
  const displayName =
    user.displayName || (user.email ? user.email.split('@')[0] : 'Commander');

  const existing = await getDoc(ref).catch((error) => {
    logFirestoreDiagnostic(error, 'get', path, user.uid);
    return null;
  });
  try {
    if (existing && existing.exists()) {
      const data = existing.data() as Record<string, unknown>;
      const patch: Record<string, unknown> = {
        uid: user.uid,
        email: user.email || (typeof data.email === 'string' ? data.email : ''),
        updatedAt: now,
      };
      if (typeof data.displayName !== 'string' || !data.displayName.trim()) {
        patch.displayName = displayName;
      }
      // Only seed auth photoURL if user has never customized or cleared their avatar
      if (
        data.avatarCleared !== true &&
        (typeof data.photoURL !== 'string' || !data.photoURL.trim()) &&
        !data.photoStoragePath &&
        user.photoURL
      ) {
        patch.photoURL = user.photoURL;
      }
      await setDoc(ref, patch, { merge: true });
      return;
    }

    await setDoc(
      ref,
      {
        uid: user.uid,
        email: user.email || '',
        displayName,
        photoURL: user.photoURL || '',
        photoStoragePath: '',
        avatarCleared: false,
        createdAt: now,
        updatedAt: now,
      },
      { merge: true }
    );
  } catch (error) {
    const scoped = createScopedError(error, 'write', path, user.uid);
    logFirestoreDiagnostic(scoped, 'write', path, user.uid);
    throw scoped;
  }
}

export function subscribeUserProfile(
  uid: string,
  fallbackUser: User,
  onUpdate: (profile: UserProfileData) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = getUserDocPath(uid);
  const check = validateAuthUidMatch(uid, auth.currentUser?.uid ?? null);
  if (!check.ok) {
    const err = createScopedError({ code: check.code, message: check.message }, 'get', path, uid);
    logFirestoreDiagnostic(err, 'get', path, uid);
    onError?.(err);
    return () => {};
  }

  return onSnapshot(
    userDocRef(uid),
    (snapshot) => {
      const data = snapshot.exists()
        ? (snapshot.data() as Record<string, unknown>)
        : undefined;
      onUpdate(deserializeUserProfile(uid, data, fallbackUser));
    },
    (error) => {
      const scoped = createScopedError(error, 'get', path, uid);
      logFirestoreDiagnostic(scoped, 'get', path, uid);
      onError?.(scoped);
    }
  );
}

export async function updateUserAvatarInFirestore(
  uid: string,
  avatar: {
    photoURL: string;
    photoStoragePath: string;
    avatarCleared: boolean;
  }
): Promise<void> {
  const path = getUserDocPath(uid);
  await assertAuthReadyForUid(uid, 'write', path);
  try {
    await setDoc(
      userDocRef(uid),
      {
        uid,
        photoURL: avatar.photoURL,
        photoStoragePath: avatar.photoStoragePath,
        avatarCleared: avatar.avatarCleared,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (error) {
    const scoped = createScopedError(error, 'write', path, uid);
    logFirestoreDiagnostic(scoped, 'write', path, uid);
    throw scoped;
  }
}

export async function getUserLastActiveConversationId(uid: string): Promise<string | null> {
  const path = getUserDocPath(uid);
  await assertAuthReadyForUid(uid, 'get', path);
  try {
    const snap = await getDoc(userDocRef(uid));
    if (!snap.exists()) return null;
    const val = snap.data()?.lastActiveConversationId;
    return typeof val === 'string' && val ? val : null;
  } catch (error) {
    const scoped = createScopedError(error, 'get', path, uid);
    logFirestoreDiagnostic(scoped, 'get', path, uid);
    throw scoped;
  }
}

export async function setUserLastActiveConversationId(
  uid: string,
  conversationId: string | null
): Promise<void> {
  const path = getUserDocPath(uid);
  await assertAuthReadyForUid(uid, 'write', path);
  try {
    await setDoc(
      userDocRef(uid),
      {
        uid,
        lastActiveConversationId: conversationId || '',
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (error) {
    const scoped = createScopedError(error, 'write', path, uid);
    logFirestoreDiagnostic(scoped, 'write', path, uid);
    throw scoped;
  }
}

export function subscribeConversations(
  uid: string,
  onUpdate: (conversations: Conversation[]) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const path = getConversationsColPath(uid);
  const check = validateAuthUidMatch(uid, auth.currentUser?.uid ?? null);
  if (!check.ok) {
    const err = createScopedError({ code: check.code, message: check.message }, 'list', path, uid);
    logFirestoreDiagnostic(err, 'list', path, uid);
    onError(err);
    return () => {};
  }

  const q = query(
    conversationsColRef(uid),
    orderBy('updatedAt', 'desc'),
    limit(MAX_CONVERSATIONS)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Conversation[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: typeof data.id === 'string' && data.id ? data.id : d.id,
          title: typeof data.title === 'string' && data.title.trim() ? data.title : 'New chat',
          model: normalizeModel(data.model),
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
          ...(data.isCustomTitle === true ? { isCustomTitle: true } : {}),
          messages: [],
        };
      });
      onUpdate(list);
    },
    (error) => {
      const scoped = createScopedError(error, 'list', path, uid);
      logFirestoreDiagnostic(scoped, 'list', path, uid);
      onError(scoped);
    }
  );
}

export function subscribeConversationMessages(
  uid: string,
  conversationId: string,
  onUpdate: (messages: Message[]) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const path = getMessagesColPath(uid, conversationId);
  const check = validateAuthUidMatch(uid, auth.currentUser?.uid ?? null);
  if (!check.ok) {
    const err = createScopedError({ code: check.code, message: check.message }, 'list', path, uid);
    logFirestoreDiagnostic(err, 'list', path, uid);
    onError(err);
    return () => {};
  }

  const q = query(
    messagesColRef(uid, conversationId),
    orderBy('createdAt', 'asc'),
    limit(MAX_MESSAGES_PER_CONVERSATION)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const deduped = new Map<string, Message>();
      for (const d of snapshot.docs) {
        const msg = deserializeMessageDoc(d.data() as Record<string, unknown>, d.id);
        deduped.set(msg.id, msg);
      }
      const list = [...deduped.values()].sort((a, b) => a.createdAt - b.createdAt);
      onUpdate(list);
    },
    (error) => {
      const scoped = createScopedError(error, 'list', path, uid);
      logFirestoreDiagnostic(scoped, 'list', path, uid);
      onError(scoped);
    }
  );
}

export async function saveConversationMeta(
  uid: string,
  conv: Pick<Conversation, 'id' | 'title' | 'model' | 'createdAt' | 'updatedAt' | 'isCustomTitle'>
): Promise<void> {
  const path = getConversationDocPath(uid, conv.id);
  await assertAuthReadyForUid(uid, 'write', path);
  const payload: Record<string, unknown> = {
    id: conv.id,
    userId: uid,
    title: conv.title || 'New chat',
    model: conv.model,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  };
  if (conv.isCustomTitle === true) {
    payload.isCustomTitle = true;
  }
  try {
    await setDoc(conversationDocRef(uid, conv.id), payload, { merge: true });
  } catch (error) {
    const scoped = createScopedError(error, 'write', path, uid);
    logFirestoreDiagnostic(scoped, 'write', path, uid);
    throw scoped;
  }
}

export async function renameConversationInCloud(
  uid: string,
  conversationId: string,
  title: string
): Promise<void> {
  const path = getConversationDocPath(uid, conversationId);
  await assertAuthReadyForUid(uid, 'update', path);
  try {
    await updateDoc(conversationDocRef(uid, conversationId), {
      userId: uid,
      title: title.trim(),
      isCustomTitle: true,
      updatedAt: Date.now(),
    });
  } catch (error) {
    const scoped = createScopedError(error, 'update', path, uid);
    logFirestoreDiagnostic(scoped, 'update', path, uid);
    throw scoped;
  }
}

export async function saveMessageToCloud(
  uid: string,
  conversationId: string,
  message: Message
): Promise<void> {
  const path = getMessageDocPath(uid, conversationId, message.id);
  await assertAuthReadyForUid(uid, 'write', path);
  const payload = serializeMessageForFirestore(message, uid);
  try {
    await setDoc(messageDocRef(uid, conversationId, message.id), payload, { merge: true });
  } catch (error) {
    const scoped = createScopedError(error, 'write', path, uid);
    logFirestoreDiagnostic(scoped, 'write', path, uid);
    throw scoped;
  }
}

export async function deleteConversationFromCloud(
  uid: string,
  conversationId: string
): Promise<void> {
  const path = getConversationDocPath(uid, conversationId);
  await assertAuthReadyForUid(uid, 'delete', path);
  try {
    const msgSnap = await getDocs(query(messagesColRef(uid, conversationId), limit(500)));
    const batch = writeBatch(db);
    for (const d of msgSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(conversationDocRef(uid, conversationId));
    await batch.commit();
  } catch (error) {
    const scoped = createScopedError(error, 'delete', path, uid);
    logFirestoreDiagnostic(scoped, 'delete', path, uid);
    throw scoped;
  }
}

export async function pruneMessagesInCloud(
  uid: string,
  conversationId: string,
  keepIds: Set<string>
): Promise<void> {
  const path = getMessagesColPath(uid, conversationId);
  await assertAuthReadyForUid(uid, 'delete', path);
  try {
    const msgSnap = await getDocs(query(messagesColRef(uid, conversationId), limit(500)));
    const toDelete = msgSnap.docs.filter((d) => !keepIds.has(d.id));
    if (toDelete.length === 0) return;
    const batch = writeBatch(db);
    for (const d of toDelete) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch (error) {
    const scoped = createScopedError(error, 'delete', path, uid);
    logFirestoreDiagnostic(scoped, 'delete', path, uid);
    throw scoped;
  }
}

export async function clearAllConversationsFromCloud(uid: string): Promise<void> {
  const path = getConversationsColPath(uid);
  await assertAuthReadyForUid(uid, 'delete', path);
  try {
    const convSnap = await getDocs(query(conversationsColRef(uid), limit(MAX_CONVERSATIONS)));
    for (const c of convSnap.docs) {
      await deleteConversationFromCloud(uid, c.id);
    }
    // Reset active chat pointer while preserving the user's profile and avatar
    await setDoc(
      userDocRef(uid),
      {
        uid,
        lastActiveConversationId: '',
        updatedAt: Date.now(),
      },
      { merge: true }
    ).catch(() => {
      // Ignore if user doc was not created yet
    });
  } catch (error) {
    const scoped = createScopedError(error, 'delete', path, uid);
    logFirestoreDiagnostic(scoped, 'delete', path, uid);
    throw scoped;
  }
}

export function formatFirestoreError(error: unknown): string {
  const scoped = error as Partial<FirestoreScopedError> | undefined;
  const context =
    scoped && scoped.operation && scoped.path
      ? {
          operation: scoped.operation,
          path: scoped.path,
          projectId: firebaseConfig.projectId,
          expectedUid: scoped.expectedUid,
          authUid: scoped.authUid ?? auth.currentUser?.uid ?? null,
        }
      : undefined;
  return formatFirestoreErrorWithContext(error, context);
}

export type FirestoreOperation = 'get' | 'list' | 'write' | 'update' | 'delete';

export interface FirestoreErrorContext {
  operation: FirestoreOperation;
  path: string;
  projectId?: string;
  expectedUid?: string | null;
  authUid?: string | null;
}

export function getUserDocPath(uid: string): string {
  return `users/${uid}`;
}

export function getConversationsColPath(uid: string): string {
  return `users/${uid}/conversations`;
}

export function getConversationDocPath(uid: string, conversationId: string): string {
  return `users/${uid}/conversations/${conversationId}`;
}

export function getMessagesColPath(uid: string, conversationId: string): string {
  return `users/${uid}/conversations/${conversationId}/messages`;
}

export function getMessageDocPath(
  uid: string,
  conversationId: string,
  messageId: string
): string {
  return `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
}

export function validateAuthUidMatch(
  expectedUid: string | null | undefined,
  currentAuthUid: string | null | undefined
): { ok: true } | { ok: false; code: 'unauthenticated' | 'permission-denied'; message: string } {
  if (!currentAuthUid) {
    return {
      ok: false,
      code: 'unauthenticated',
      message: 'Authentication has not finished loading or you are signed out. Please sign in again.',
    };
  }
  if (!expectedUid || expectedUid !== currentAuthUid) {
    return {
      ok: false,
      code: 'permission-denied',
      message: 'Authenticated user ID does not match the requested Firestore document path.',
    };
  }
  return { ok: true };
}

function redactUidInPath(path: string, uid?: string | null): string {
  if (!uid || uid.length < 6) return path;
  return path.split(uid).join('{uid}');
}

export function formatFirestoreErrorWithContext(
  error: unknown,
  context?: FirestoreErrorContext
): string {
  const errObj = (error ?? {}) as { code?: string; message?: string };
  const code = errObj.code || '';

  if (code === 'permission-denied') {
    if (context) {
      const readablePath = redactUidInPath(context.path, context.expectedUid);
      const opLabel =
        context.operation === 'list'
          ? 'listing'
          : context.operation === 'get'
            ? 'reading'
            : context.operation === 'update'
              ? 'updating'
              : context.operation === 'delete'
                ? 'deleting'
                : 'writing';
      const projectNote = context.projectId ? ` on project "${context.projectId}"` : '';
      const uidMismatchNote =
        context.expectedUid && context.authUid && context.expectedUid !== context.authUid
          ? ' Signed-in UID does not match the path UID.'
          : '';
      return `Cloud sync permission denied while ${opLabel} "${readablePath}"${projectNote}.${uidMismatchNote} Verify your published Firestore Security Rules allow the signed-in owner (request.auth.uid == userId) to access this path.`;
    }
    return 'Cloud sync permission denied. Verify that your Firestore Security Rules allow authenticated users to read and write their own users/{uid}/conversations documents.';
  }

  if (code === 'failed-precondition') {
    return 'Cloud Firestore query requires an index or local storage lock. Check the browser console for the exact Firestore message.';
  }

  if (code === 'unavailable') {
    return 'Cloud Firestore is temporarily unavailable or you are offline. Changes are queued locally and will sync when connectivity returns.';
  }

  if (code === 'resource-exhausted') {
    return 'Cloud Firestore quota exceeded. Please try again later or review your Firebase plan.';
  }

  if (code === 'unauthenticated') {
    return 'Your session expired or authentication is still loading. Please sign in again to sync your conversations.';
  }

  return 'Unable to synchronize chats with Cloud Firestore. Check your connection and try again.';
}

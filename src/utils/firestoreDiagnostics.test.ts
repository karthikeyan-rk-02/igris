import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFirestoreErrorWithContext,
  getConversationDocPath,
  getConversationsColPath,
  getMessageDocPath,
  getMessagesColPath,
  getUserDocPath,
  validateAuthUidMatch,
} from './firestoreDiagnostics.ts';

test('Firestore path builders match users/{uid}/conversations/{conversationId}/messages/{messageId}', () => {
  assert.equal(getUserDocPath('abc123'), 'users/abc123');
  assert.equal(getConversationsColPath('abc123'), 'users/abc123/conversations');
  assert.equal(getConversationDocPath('abc123', 'conv_1'), 'users/abc123/conversations/conv_1');
  assert.equal(
    getMessagesColPath('abc123', 'conv_1'),
    'users/abc123/conversations/conv_1/messages'
  );
  assert.equal(
    getMessageDocPath('abc123', 'conv_1', 'msg_9'),
    'users/abc123/conversations/conv_1/messages/msg_9'
  );
});

test('validateAuthUidMatch rejects unauthenticated and mismatched UIDs', () => {
  const signedOut = validateAuthUidMatch('user_abc', null);
  assert.equal(signedOut.ok, false);
  if (!signedOut.ok) assert.equal(signedOut.code, 'unauthenticated');

  const mismatched = validateAuthUidMatch('user_abc', 'user_xyz');
  assert.equal(mismatched.ok, false);
  if (!mismatched.ok) assert.equal(mismatched.code, 'permission-denied');

  const matched = validateAuthUidMatch('user_abc', 'user_abc');
  assert.equal(matched.ok, true);
});

test('formatFirestoreErrorWithContext pinpoints operation, redacted path, project, and UID mismatch', () => {
  const listMsg = formatFirestoreErrorWithContext(
    { code: 'permission-denied' },
    {
      operation: 'list',
      path: 'users/uid987654/conversations',
      projectId: 'igris-4268b',
      expectedUid: 'uid987654',
      authUid: 'uid987654',
    }
  );
  assert.match(listMsg, /listing "users\/\{uid\}\/conversations"/);
  assert.match(listMsg, /igris-4268b/);
  assert.doesNotMatch(listMsg, /uid987654/);

  const mismatchMsg = formatFirestoreErrorWithContext(
    { code: 'permission-denied' },
    {
      operation: 'write',
      path: 'users/uid987654/conversations/conv_1',
      projectId: 'igris-4268b',
      expectedUid: 'uid987654',
      authUid: 'other_uid',
    }
  );
  assert.match(mismatchMsg, /Signed-in UID does not match/);
});

test('formatFirestoreErrorWithContext handles failed-precondition, unauthenticated, and offline', () => {
  assert.match(
    formatFirestoreErrorWithContext({ code: 'failed-precondition' }),
    /requires an index/i
  );
  assert.match(
    formatFirestoreErrorWithContext({ code: 'unauthenticated' }),
    /session expired/i
  );
  assert.match(formatFirestoreErrorWithContext({ code: 'unavailable' }), /offline/i);
});

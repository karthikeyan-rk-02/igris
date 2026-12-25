import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_AVATAR_BYTES,
  buildAvatarStoragePath,
  formatFileSize,
  isOwnedAvatarStoragePath,
  mapStorageErrorMessage,
  resolveEffectiveAvatarUrl,
  validateAvatarFile,
} from './profileAvatar.ts';

test('validateAvatarFile accepts JPG, JPEG, PNG, and WebP under 5 MB', () => {
  const jpg = validateAvatarFile({ name: 'hero.jpg', type: 'image/jpeg', size: 120_000 });
  assert.equal(jpg.valid, true);
  assert.equal(jpg.extension, 'jpg');
  assert.equal(jpg.mimeType, 'image/jpeg');

  const png = validateAvatarFile({ name: 'crest.PNG', type: 'image/png', size: 250_000 });
  assert.equal(png.valid, true);
  assert.equal(png.extension, 'png');

  const webp = validateAvatarFile({ name: 'shadow.webp', type: 'image/webp', size: 80_000 });
  assert.equal(webp.valid, true);
  assert.equal(webp.extension, 'webp');

  const inferred = validateAvatarFile({ name: 'photo.jpeg', type: '', size: 40_000 });
  assert.equal(inferred.valid, true);
  assert.equal(inferred.extension, 'jpg');
});

test('validateAvatarFile rejects unsupported types, empty files, and oversized files', () => {
  const gif = validateAvatarFile({ name: 'anim.gif', type: 'image/gif', size: 50_000 });
  assert.equal(gif.valid, false);
  assert.match(gif.error ?? '', /JPG, JPEG, PNG, or WebP/);

  const svg = validateAvatarFile({ name: 'vector.svg', type: 'image/svg+xml', size: 10_000 });
  assert.equal(svg.valid, false);

  const disguised = validateAvatarFile({ name: 'fake.png', type: 'text/html', size: 10_000 });
  assert.equal(disguised.valid, false);

  const empty = validateAvatarFile({ name: 'empty.png', type: 'image/png', size: 0 });
  assert.equal(empty.valid, false);

  const tooBig = validateAvatarFile({
    name: 'huge.webp',
    type: 'image/webp',
    size: MAX_AVATAR_BYTES + 1,
  });
  assert.equal(tooBig.valid, false);
  assert.match(tooBig.error ?? '', /5 MB/);
});

test('buildAvatarStoragePath creates unique UID-scoped paths and validates ownership', () => {
  const path = buildAvatarStoragePath('user_123', 'webp', 1700000000000, 'abc123');
  assert.equal(path, 'users/user_123/avatar/profile-1700000000000-abc123.webp');
  assert.equal(isOwnedAvatarStoragePath('user_123', path), true);
  assert.equal(isOwnedAvatarStoragePath('other_user', path), false);
  assert.equal(isOwnedAvatarStoragePath('user_123', 'users/user_123/avatar/../evil.png'), false);
  assert.equal(isOwnedAvatarStoragePath('user_123', 'users/user_123/other/file.png'), false);
});

test('resolveEffectiveAvatarUrl prioritizes Firestore custom URL and respects avatarCleared', () => {
  const baseProfile = {
    uid: 'u1',
    email: 'a@b.com',
    displayName: 'Commander',
    photoURL: 'https://firebasestorage.googleapis.com/custom.png',
    photoStoragePath: 'users/u1/avatar/custom.png',
    avatarCleared: false,
  };

  assert.equal(
    resolveEffectiveAvatarUrl({ profile: baseProfile, authPhotoURL: 'https://google.com/old.png' }),
    'https://firebasestorage.googleapis.com/custom.png'
  );

  assert.equal(
    resolveEffectiveAvatarUrl({
      profile: { ...baseProfile, photoURL: '', avatarCleared: true },
      authPhotoURL: 'https://google.com/old.png',
    }),
    null
  );

  assert.equal(
    resolveEffectiveAvatarUrl({
      profile: { ...baseProfile, photoURL: '', avatarCleared: false },
      authPhotoURL: 'https://google.com/old.png',
    }),
    'https://google.com/old.png'
  );

  assert.equal(resolveEffectiveAvatarUrl({ profile: null, authPhotoURL: null }), null);
});

test('formatFileSize and mapStorageErrorMessage handle edge cases cleanly', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.50 MB');

  assert.match(mapStorageErrorMessage({ code: 'storage/unauthorized' }), /Permission denied/);
  assert.match(mapStorageErrorMessage({ code: 'storage/bucket-not-found' }), /not enabled yet/);
  assert.match(mapStorageErrorMessage({ code: 'storage/canceled' }), /canceled/i);
  assert.match(
    mapStorageErrorMessage({ code: 'storage/retry-limit-exceeded' }),
    /network issue/i
  );
});

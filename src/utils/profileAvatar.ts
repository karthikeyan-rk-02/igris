export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedAvatarMimeType = (typeof ALLOWED_AVATAR_MIME_TYPES)[number];

export const ALLOWED_AVATAR_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export interface AvatarValidationResult {
  valid: boolean;
  error?: string;
  mimeType?: AllowedAvatarMimeType;
  extension?: 'jpg' | 'png' | 'webp';
}

export interface UserProfileData {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  photoStoragePath: string;
  avatarCleared: boolean;
  updatedAt?: number;
}

export function extractExtensionFromMime(mimeType: string): 'jpg' | 'png' | 'webp' | null {
  const normalized = mimeType.toLowerCase().trim();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'jpg';
  if (normalized === 'image/png') return 'png';
  if (normalized === 'image/webp') return 'webp';
  return null;
}

function inferMimeFromFileName(fileName: string): AllowedAvatarMimeType | null {
  const match = fileName.toLowerCase().trim().match(/\.([a-z0-9]+)$/);
  if (!match) return null;
  const ext = match[1];
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return null;
}

export function validateAvatarFile(file: {
  name: string;
  type: string;
  size: number;
}): AvatarValidationResult {
  const rawMime = (file.type || '').toLowerCase().trim();
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const matchedMime = ALLOWED_AVATAR_MIME_TYPES.includes(normalizedMime as AllowedAvatarMimeType)
    ? (normalizedMime as AllowedAvatarMimeType)
    : inferMimeFromFileName(file.name);

  if (!matchedMime) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WebP file.',
    };
  }

  // If browser provided a non-empty MIME type that does not match allowed image types, reject it
  if (
    rawMime &&
    rawMime !== 'image/jpg' &&
    !ALLOWED_AVATAR_MIME_TYPES.includes(rawMime as AllowedAvatarMimeType)
  ) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WebP file.',
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'The selected image file appears to be empty.',
    };
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      error: 'Image is too large. Please choose a file smaller than 5 MB.',
    };
  }

  const extension = extractExtensionFromMime(matchedMime);
  if (!extension) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WebP file.',
    };
  }

  return {
    valid: true,
    mimeType: matchedMime,
    extension,
  };
}

/**
 * Generates a strict UID-scoped path with a unique filename so replacing an
 * avatar automatically busts browser/CDN caches on every signed-in device.
 */
export function buildAvatarStoragePath(
  uid: string,
  extension: 'jpg' | 'png' | 'webp',
  timestamp: number = Date.now(),
  nonce: string = Math.random().toString(36).slice(2, 8)
): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) {
    throw new Error('Cannot build avatar path without a valid user ID.');
  }
  const safeNonce = nonce.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'img';
  return `users/${safeUid}/avatar/profile-${Math.floor(timestamp)}-${safeNonce}.${extension}`;
}

export function isOwnedAvatarStoragePath(uid: string, storagePath: string): boolean {
  if (!uid || !storagePath) return false;
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) return false;
  const prefix = `users/${safeUid}/avatar/`;
  if (!storagePath.startsWith(prefix)) return false;
  const remainder = storagePath.slice(prefix.length);
  return Boolean(remainder && !remainder.includes('/') && !remainder.includes('..'));
}

export function resolveEffectiveAvatarUrl(params: {
  profile: UserProfileData | null;
  authPhotoURL?: string | null;
}): string | null {
  const { profile, authPhotoURL } = params;
  if (profile?.avatarCleared === true) {
    return null;
  }
  if (profile?.photoURL && profile.photoURL.trim()) {
    return profile.photoURL.trim();
  }
  if (authPhotoURL && authPhotoURL.trim()) {
    return authPhotoURL.trim();
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function mapStorageErrorMessage(error: unknown): string {
  const errObj = (error ?? {}) as { code?: string; message?: string };
  const code = errObj.code || '';
  const message = (errObj.message || '').toLowerCase();

  switch (code) {
    case 'storage/unauthorized':
      return 'Permission denied while accessing Firebase Storage. Publish the Storage Security Rules allowing authenticated users to manage users/{uid}/avatar/.';
    case 'storage/unauthenticated':
      return 'Your session expired. Please sign in again to update your profile picture.';
    case 'storage/canceled':
      return 'Upload canceled.';
    case 'storage/bucket-not-found':
      return 'Firebase Storage is not enabled yet for project igris-4268b. Open Firebase Console → Storage → Get started, then try again.';
    case 'storage/object-not-found':
      return 'The image could not be found in Firebase Storage. If Storage is not enabled yet for igris-4268b, enable it in Firebase Console.';
    case 'storage/quota-exceeded':
      return 'Firebase Storage quota exceeded. Please try again later or review your Firebase plan.';
    case 'storage/retry-limit-exceeded':
      return 'Upload timed out due to a network issue. Check your connection and try again.';
    case 'storage/invalid-checksum':
      return 'The image was corrupted during upload. Please try again.';
    case 'storage/invalid-format':
      return 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WebP file.';
    case 'storage/server-file-wrong-size':
      return 'Upload did not complete cleanly. Please try again.';
    case 'permission-denied':
      return 'Could not save your profile picture URL to Firestore. Verify your Firestore Security Rules for users/{uid}.';
    case 'unavailable':
      return 'Unable to reach Firebase right now. Check your internet connection and try again.';
    default:
      if (message.includes('404') || message.includes('not found') || message.includes('bucket')) {
        return 'Firebase Storage is not enabled yet for project igris-4268b. Enable Storage in Firebase Console and publish storage.rules, then try again.';
      }
      if (message.includes('network') || message.includes('offline') || message.includes('failed to fetch')) {
        return 'Network error while uploading. Check your internet connection and try again.';
      }
      if (message.includes('cors')) {
        return 'Upload was blocked by Firebase Storage CORS settings. Ensure your Storage bucket is initialized for igris-4268b.';
      }
      return 'Failed to upload profile picture. Verify Firebase Storage is enabled and try again.';
  }
}

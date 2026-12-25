import { updateProfile, type User } from 'firebase/auth';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import {
  buildAvatarStoragePath,
  isOwnedAvatarStoragePath,
  mapStorageErrorMessage,
  validateAvatarFile,
} from '../utils/profileAvatar.ts';
import { storage } from './firebase.ts';
import { updateUserAvatarInFirestore } from './firestoreChat.ts';

export interface ActiveAvatarUpload {
  task: UploadTask;
  promise: Promise<{ photoURL: string; photoStoragePath: string }>;
  cancel: () => void;
}

/**
 * Starts a real resumable upload to Firebase Storage under users/{uid}/avatar/.
 * Once uploaded, saves the download URL and storage path to Firestore first,
 * then deletes the previous owned avatar file so failed saves never lose the
 * existing profile picture.
 */
export function startProfileAvatarUpload(params: {
  user: User;
  file: File;
  previousStoragePath?: string;
  onProgress?: (percent: number) => void;
}): ActiveAvatarUpload {
  const { user, file, previousStoragePath, onProgress } = params;
  const validation = validateAvatarFile(file);
  if (!validation.valid || !validation.extension || !validation.mimeType) {
    throw new Error(validation.error || 'Please choose a valid JPG, JPEG, PNG, or WebP image.');
  }

  const storagePath = buildAvatarStoragePath(user.uid, validation.extension);
  const storageRef = ref(storage, storagePath);

  const task = uploadBytesResumable(storageRef, file, {
    contentType: validation.mimeType,
    cacheControl: 'public, max-age=3600',
  });

  const promise = new Promise<{ photoURL: string; photoStoragePath: string }>(
    (resolve, reject) => {
      task.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.totalBytes > 0 && onProgress) {
            const pct = Math.min(
              100,
              Math.max(0, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
            );
            onProgress(pct);
          }
        },
        (error) => {
          reject(new Error(mapStorageErrorMessage(error)));
        },
        () => {
          void (async () => {
            try {
              const downloadURL = await getDownloadURL(task.snapshot.ref);

              await updateUserAvatarInFirestore(user.uid, {
                photoURL: downloadURL,
                photoStoragePath: storagePath,
                avatarCleared: false,
              });

              // Best-effort Firebase Auth profile sync (Firestore remains source of truth)
              await updateProfile(user, { photoURL: downloadURL }).catch(() => {});

              // Clean up previous owned avatar only after the new URL is safely persisted
              if (
                previousStoragePath &&
                previousStoragePath !== storagePath &&
                isOwnedAvatarStoragePath(user.uid, previousStoragePath)
              ) {
                await deleteObject(ref(storage, previousStoragePath)).catch(() => {
                  // Ignore missing previous file
                });
              }

              onProgress?.(100);
              resolve({ photoURL: downloadURL, photoStoragePath: storagePath });
            } catch (err) {
              // If Firestore write fails after upload, remove the orphaned newly uploaded object
              await deleteObject(storageRef).catch(() => {});
              reject(new Error(mapStorageErrorMessage(err)));
            }
          })();
        }
      );
    }
  );

  return {
    task,
    promise,
    cancel: () => {
      task.cancel();
    },
  };
}

/**
 * Deletes the user's stored avatar file (if owned and present in Storage) and
 * marks their Firestore profile so every signed-in device switches back to the
 * default IGRIS avatar—even if the user originally signed in with Google.
 */
export async function removeProfileAvatar(params: {
  user: User;
  currentStoragePath?: string;
}): Promise<void> {
  const { user, currentStoragePath } = params;

  try {
    await updateUserAvatarInFirestore(user.uid, {
      photoURL: '',
      photoStoragePath: '',
      avatarCleared: true,
    });

    await updateProfile(user, { photoURL: '' }).catch(() => {});

    if (currentStoragePath && isOwnedAvatarStoragePath(user.uid, currentStoragePath)) {
      await deleteObject(ref(storage, currentStoragePath)).catch((error) => {
        const code = ((error ?? {}) as { code?: string }).code || '';
        // Ignore already-deleted or uninitialized objects when clearing profile
        if (code !== 'storage/object-not-found' && code !== 'storage/bucket-not-found') {
          throw error;
        }
      });
    }
  } catch (error) {
    throw new Error(mapStorageErrorMessage(error));
  }
}

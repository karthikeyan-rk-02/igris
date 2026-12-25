import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  removeProfileAvatar,
  startProfileAvatarUpload,
  type ActiveAvatarUpload,
} from '../services/profileStorage.ts';
import {
  formatFileSize,
  validateAvatarFile,
} from '../utils/profileAvatar.ts';
import { UserAvatar } from './UserAvatar.tsx';

interface ProfilePictureModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  displayName: string;
  currentAvatarUrl: string | null;
  currentStoragePath?: string;
  onAvatarUpdated: (patch: {
    photoURL: string;
    photoStoragePath: string;
    avatarCleared: boolean;
  }) => void;
}

const ACCEPTED_FILE_TYPES = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export function ProfilePictureModal({
  isOpen,
  onClose,
  user,
  displayName,
  currentAvatarUrl,
  currentStoragePath,
  onAvatarUpdated,
}: ProfilePictureModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeUploadRef = useRef<ActiveAvatarUpload | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isRemoving, setIsRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const clearSelectedFile = useCallback(() => {
    setSelectedFile(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const resetModalState = useCallback(() => {
    clearSelectedFile();
    setIsDragging(false);
    setIsUploading(false);
    setUploadProgress(0);
    setIsRemoving(false);
    setConfirmRemove(false);
    setError(null);
    setStatusMessage(null);
  }, [clearSelectedFile]);

  // Revoke object URL when modal closes or unmounts
  useEffect(() => {
    if (!isOpen) {
      if (activeUploadRef.current) {
        activeUploadRef.current.cancel();
        activeUploadRef.current = null;
      }
      resetModalState();
    }
  }, [isOpen, resetModalState]);

  useEffect(() => {
    return () => {
      if (activeUploadRef.current) {
        activeUploadRef.current.cancel();
        activeUploadRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleClose = useCallback(() => {
    if (activeUploadRef.current) {
      activeUploadRef.current.cancel();
      activeUploadRef.current = null;
    }
    resetModalState();
    onClose();
  }, [onClose, resetModalState]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  const handleFilePicked = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      setError(null);
      setStatusMessage(null);
      setConfirmRemove(false);

      const validation = validateAvatarFile(file);
      if (!validation.valid) {
        setError(validation.error || 'Unsupported image file.');
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      const nextUrl = URL.createObjectURL(file);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setSelectedFile(file);
    },
    []
  );

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading || isRemoving) return;
    const file = e.dataTransfer.files?.[0];
    handleFilePicked(file);
  };

  const handleCancelUpload = () => {
    if (activeUploadRef.current) {
      activeUploadRef.current.cancel();
      activeUploadRef.current = null;
      setIsUploading(false);
      setUploadProgress(0);
      setStatusMessage('Upload canceled.');
      return;
    }
    if (selectedFile) {
      clearSelectedFile();
      setError(null);
      setStatusMessage(null);
      return;
    }
    handleClose();
  };

  const handleSaveUpload = async () => {
    if (!selectedFile || isUploading || isRemoving) return;
    if (!navigator.onLine) {
      setError('You appear to be offline. Reconnect to upload your profile picture.');
      return;
    }

    setError(null);
    setStatusMessage(null);
    setIsUploading(true);
    setUploadProgress(0);

    try {
      const upload = startProfileAvatarUpload({
        user,
        file: selectedFile,
        previousStoragePath: currentStoragePath,
        onProgress: (pct) => setUploadProgress(pct),
      });
      activeUploadRef.current = upload;

      const result = await upload.promise;
      activeUploadRef.current = null;

      onAvatarUpdated({
        photoURL: result.photoURL,
        photoStoragePath: result.photoStoragePath,
        avatarCleared: false,
      });

      clearSelectedFile();
      setIsUploading(false);
      setUploadProgress(100);
      setStatusMessage('Profile picture updated and synced across your devices.');
    } catch (err) {
      activeUploadRef.current = null;
      setIsUploading(false);
      setUploadProgress(0);
      const message = err instanceof Error ? err.message : 'Upload failed. Please try again.';
      if (message === 'Upload canceled.') {
        setStatusMessage('Upload canceled.');
      } else {
        setError(message);
      }
    }
  };

  const handleRemoveAvatar = async () => {
    if (isUploading || isRemoving) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      setError(null);
      setStatusMessage(null);
      return;
    }
    if (!navigator.onLine) {
      setError('You appear to be offline. Reconnect to remove your profile picture.');
      return;
    }

    setError(null);
    setStatusMessage(null);
    setIsRemoving(true);

    try {
      await removeProfileAvatar({
        user,
        currentStoragePath,
      });
      onAvatarUpdated({
        photoURL: '',
        photoStoragePath: '',
        avatarCleared: true,
      });
      clearSelectedFile();
      setConfirmRemove(false);
      setStatusMessage('Profile picture removed. Default IGRIS avatar restored.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove profile picture.');
    } finally {
      setIsRemoving(false);
    }
  };

  if (!isOpen) return null;

  const displayedSrc = previewUrl ?? currentAvatarUrl;
  const hasExistingAvatar = Boolean(currentAvatarUrl);
  const busy = isUploading || isRemoving;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-picture-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) handleClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl shadow-black/60 animate-igris-fade-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Camera className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            <h2
              id="profile-picture-modal-title"
              className="text-[15px] font-semibold text-[var(--text-primary)]"
            >
              Edit Profile Picture
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close profile picture editor"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-5">
          {/* Avatar preview & drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
              isDragging
                ? 'border-[#3B82F6] bg-[#2563EB]/10'
                : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/70'
            }`}
          >
            <div className="relative">
              <UserAvatar
                src={displayedSrc}
                alt={previewUrl ? 'New profile picture preview' : `${displayName} profile picture`}
                size="xl"
                className="shadow-lg shadow-black/40"
              />
              {!busy && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={hasExistingAvatar || previewUrl ? 'Replace image' : 'Choose image'}
                  title={hasExistingAvatar || previewUrl ? 'Replace image' : 'Choose image'}
                  className="absolute bottom-0 right-0 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-md transition-colors hover:border-[#3B82F6] hover:bg-[#2563EB] hover:text-white cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="mt-4 space-y-1">
              {selectedFile ? (
                <>
                  <p className="text-xs font-semibold text-[#60A5FA]">Preview ready to save</p>
                  <p className="max-w-[280px] truncate text-xs text-[var(--text-secondary)]">
                    {selectedFile.name} · {formatFileSize(selectedFile.size)}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    {hasExistingAvatar
                      ? 'Drop a new image here or choose a file to replace'
                      : 'Drop an image here or choose a file from your device'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    JPG, JPEG, PNG, or WebP · Max 5 MB
                  </p>
                </>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              aria-label="Choose profile picture file"
              className="sr-only"
              onChange={(e) => handleFilePicked(e.target.files?.[0])}
            />
          </div>

          {/* Upload progress */}
          {isUploading && (
            <div className="space-y-1.5" role="status" aria-live="polite">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[#60A5FA]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Uploading to cloud…
                </span>
                <span className="tabular-nums text-[var(--text-secondary)]">{uploadProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.max(uploadProgress, 4)}%` }}
                />
              </div>
            </div>
          )}

          {/* Error alert */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#7F1D1D] bg-[#7F1D1D]/20 px-3.5 py-2.5 text-xs leading-relaxed text-[#FCA5A5]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Success / info status */}
          {statusMessage && !error && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-800/70 bg-emerald-950/40 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-300"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Controls */}
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[#3B82F6]/60 hover:bg-[var(--bg-elevated)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{hasExistingAvatar || selectedFile ? 'Replace image' : 'Upload image'}</span>
              </button>

              {selectedFile && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveUpload()}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] disabled:opacity-55 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save picture</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {hasExistingAvatar && !isUploading ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemoveAvatar()}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    confirmRemove
                      ? 'bg-[#DC2626] text-white hover:bg-[#b91c1c]'
                      : 'text-[#FCA5A5] hover:bg-[#7F1D1D]/30'
                  }`}
                >
                  {isRemoving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Removing…</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{confirmRemove ? 'Confirm remove' : 'Remove picture'}</span>
                    </>
                  )}
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={handleCancelUpload}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--border-color)] px-4 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {isUploading ? 'Cancel upload' : selectedFile ? 'Cancel preview' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

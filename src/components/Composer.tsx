import {
  ArrowUp,
  ImagePlus,
  Paperclip,
  Plus,
  Square,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ImageAspectRatio, MessageAttachment } from '../types/chat.ts';
import { createId } from '../utils/chatHelpers.ts';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const ASPECT_RATIOS: ImageAspectRatio[] = ['1:1', '16:9', '9:16', '4:3', '3:4'];

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  isOnline: boolean;
  sendOnEnter: boolean;
  offlineNotice?: string | null;
  attachments: MessageAttachment[];
  onAddAttachments: (items: MessageAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  imageMode: boolean;
  onToggleImageMode: (enabled: boolean) => void;
  aspectRatio: ImageAspectRatio;
  onAspectRatioChange: (ratio: ImageAspectRatio) => void;
  imageGenerationAvailable: boolean;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  isOnline,
  sendOnEnter,
  offlineNotice,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  imageMode,
  onToggleImageMode,
  aspectRatio,
  onAspectRatioChange,
  imageGenerationAvailable,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Auto-resize textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
  }, [value]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

  const handleFiles = async (files: FileList | File[]) => {
    setUploadError(null);
    const list = Array.from(files);
    if (list.length === 0) return;

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setUploadError(`You can attach up to ${MAX_ATTACHMENTS} images per command.`);
      return;
    }

    const accepted: MessageAttachment[] = [];
    for (const file of list.slice(0, remaining)) {
      if (!ALLOWED_TYPES.includes(file.type as (typeof ALLOWED_TYPES)[number])) {
        setUploadError('Only PNG, JPEG, and WebP images are supported.');
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setUploadError('Each uploaded image must be 4 MB or smaller.');
        continue;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        accepted.push({
          id: createId('att'),
          name: file.name || 'image',
          mimeType: file.type as MessageAttachment['mimeType'],
          dataUrl,
        });
      } catch {
        setUploadError('Failed to read one of the selected images.');
      }
    }

    if (accepted.length > 0) {
      onToggleImageMode(false);
      onAddAttachments(accepted);
    }
  };

  const canSend =
    !isStreaming && (value.trim().length > 0 || (!imageMode && attachments.length > 0));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && sendOnEnter && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) {
        onSend();
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      const hasImage = Array.from(items).some((f) => f.type.startsWith('image/'));
      if (hasImage) {
        e.preventDefault();
        void handleFiles(items);
      }
    }
  };

  const placeholderText = imageMode
    ? 'Describe the image you want IGRIS to create...'
    : isOnline
      ? 'Command IGRIS'
      : 'Command IGRIS (draft saved offline)';

  return (
    <div
      className="shrink-0 bg-[var(--bg-main)] px-3 pt-2 pb-safe sm:px-6"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer?.files?.length) {
          void handleFiles(e.dataTransfer.files);
        }
      }}
    >
      <div className="mx-auto w-full max-w-[780px]">
        {(!isOnline || offlineNotice) && (
          <div
            role="status"
            className="mb-2 flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
            <span>
              {offlineNotice ||
                'You are offline. Saved conversations remain readable, and your draft is saved locally.'}
            </span>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#7F1D1D] bg-[#7F1D1D]/20 px-3.5 py-2 text-xs text-[#FCA5A5]"
          >
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss upload error"
              className="rounded p-0.5 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div
          className={`rounded-2xl border bg-[var(--bg-card)] px-3 py-2.5 transition-all duration-150 ${
            isDragging
              ? 'border-[#3B82F6] shadow-[0_0_0_3px_rgba(59,130,246,0.18)]'
              : imageMode
                ? 'border-[#DC2626]/55 focus-within:border-[#DC2626]/80 focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.1)]'
                : 'border-[var(--border-color)] focus-within:border-[#3B82F6]/70 focus-within:shadow-[0_0_0_3px_rgba(59,130,246,0.1)]'
          }`}
        >
          {/* Image mode toolbar row */}
          {imageMode && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <ImagePlus className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
                <span>Image generation mode</span>
                {!imageGenerationAvailable && (
                  <span className="text-[11px] font-normal text-[#FCA5A5]">
                    · Disabled on server
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-0.5 rounded-lg bg-[var(--bg-secondary)] p-0.5">
                  {ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onAspectRatioChange(ratio)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                        aspectRatio === ratio
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onToggleImageMode(false)}
                  aria-label="Exit image creation mode"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Uploaded image previews */}
          {attachments.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="group relative h-16 w-16 overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]"
                >
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-[#DC2626] transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            {/* Hidden file input for image uploads */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void handleFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            {/* Tools & attachments button */}
            <div ref={menuRef} className="relative shrink-0 pb-0.5">
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Open composer tools"
                aria-expanded={menuOpen}
                title="Add image or tool"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:opacity-45 cursor-pointer"
              >
                <Plus
                  className={`h-[19px] w-[19px] transition-transform duration-150 ${
                    menuOpen ? 'rotate-45' : ''
                  }`}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Composer tools"
                  className="absolute bottom-full left-0 z-30 mb-2 w-60 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-1.5 shadow-xl shadow-black/45 animate-igris-fade-up"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-secondary)] cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                    <div>
                      <div className="font-medium">Upload image</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        PNG, JPEG, or WebP (max 4 MB)
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleImageMode(true);
                      textareaRef.current?.focus();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-secondary)] cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                    <div>
                      <div className="font-medium">Generate image</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {imageGenerationAvailable
                          ? 'Create an original illustration'
                          : 'Disabled on server'}
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Direct image-generation mode toggle */}
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => {
                onToggleImageMode(!imageMode);
                textareaRef.current?.focus();
              }}
              aria-label={imageMode ? 'Exit image generation mode' : 'Toggle image generation mode'}
              aria-pressed={imageMode}
              title={imageMode ? 'Exit image generation mode' : 'Generate Image'}
              className={`mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:opacity-45 cursor-pointer ${
                imageMode
                  ? 'bg-[#DC2626]/20 text-[#FCA5A5] ring-1 ring-[#DC2626]/50'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ImagePlus className="h-[18px] w-[18px]" />
            </button>

            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              rows={1}
              placeholder={placeholderText}
              aria-label="Command IGRIS"
              className="igris-scroll max-h-48 min-h-[28px] flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            <div className="flex shrink-0 items-center pb-0.5">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  title="Stop generation"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#DC2626] text-white transition-colors hover:bg-[#b91c1c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : imageMode ? (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!canSend}
                  aria-label="Generate Image"
                  title="Generate Image"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] whitespace-nowrap ${
                    canSend
                      ? 'bg-[#DC2626] text-white hover:bg-[#b91c1c] cursor-pointer'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed'
                  }`}
                >
                  <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Generate Image</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!canSend}
                  aria-label="Send message"
                  title={sendOnEnter ? 'Send (Enter)' : 'Send message'}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    canSend
                      ? 'bg-[#2563EB] text-white hover:bg-[#3B82F6] cursor-pointer'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed'
                  }`}
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2 pb-1 text-center text-[11px] text-[var(--text-muted)]">
          IGRIS can make mistakes. Verify important information.
          {sendOnEnter ? ' Shift + Enter for a new line.' : ''}
        </p>
      </div>
    </div>
  );
}

import {
  AlertTriangle,
  ArrowDown,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Message } from '../types/chat.ts';
import { formatMessageTime } from '../utils/chatHelpers.ts';
import { BrandMark } from './BrandMark.tsx';
import { MarkdownMessage } from './MarkdownMessage.tsx';

interface MessageListProps {
  messages: Message[];
  isStreaming: boolean;
  streamingMessageId: string | null;
  showTimestamps: boolean;
  compactMessages: boolean;
  onRegenerate: () => void;
  onEditLatestUserMessage: (newContent: string) => void;
  onRetryFailedMessage: () => void;
}

export function MessageList({
  messages,
  isStreaming,
  streamingMessageId,
  showTimestamps,
  compactMessages,
  onRegenerate,
  onEditLatestUserMessage,
  onRetryFailedMessage,
}: MessageListProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  let latestUserIndex = -1;
  let latestAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (latestUserIndex === -1 && messages[i].role === 'user') latestUserIndex = i;
    if (latestAssistantIndex === -1 && messages[i].role === 'assistant') latestAssistantIndex = i;
    if (latestUserIndex !== -1 && latestAssistantIndex !== -1) break;
  }

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomSentinelRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsNearBottom(distance < 120);
  }, []);

  useEffect(() => {
    if (isNearBottom) {
      scrollToBottom(isStreaming ? 'auto' : 'smooth');
    }
  }, [messages, isStreaming, isNearBottom, scrollToBottom]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadImage = (dataUrl: string, mimeType: string, prompt: string) => {
    const slug = prompt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'igris-image';
    const mime = (mimeType || '').toLowerCase();
    const ext =
      mime.includes('jpeg') || mime.includes('jpg') || dataUrl.includes('image/jpeg')
        ? 'jpg'
        : mime.includes('webp') || dataUrl.includes('image/webp')
          ? 'webp'
          : 'png';
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${slug}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const getErrorHeading = (code?: string): string | null => {
    switch (code) {
      case 'AUTH_ERROR':
        return 'Authentication error';
      case 'QUOTA_BILLING_REQUIRED':
        return 'Billing-enabled API key required';
      case 'QUOTA_EXCEEDED':
        return 'Quota exceeded';
      case 'UNSUPPORTED_MODEL':
        return 'Unsupported image model';
      case 'NETWORK_ERROR':
        return 'Network error';
      case 'CONTENT_BLOCKED':
        return 'Prompt blocked';
      case 'NO_IMAGE_OUTPUT':
        return 'No image returned';
      case 'IMAGE_GEN_DISABLED':
        return 'Image generation disabled';
      default:
        return null;
    }
  };

  const handleStartEdit = (msg: Message) => {
    setEditingId(msg.id);
    setEditValue(msg.content);
  };

  const handleSubmitEdit = () => {
    const trimmed = editValue.trim();
    if (!trimmed) return;
    setEditingId(null);
    setEditValue('');
    onEditLatestUserMessage(trimmed);
  };

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="igris-scroll h-full overflow-y-auto"
      >
        <div
          className={`mx-auto w-full max-w-[780px] px-4 sm:px-6 ${
            compactMessages ? 'py-5 space-y-5' : 'py-7 space-y-7'
          }`}
        >
          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            const isThisStreaming = isStreaming && msg.id === streamingMessageId;
            const isLatestUser = idx === latestUserIndex;
            const isLatestAssistant = idx === latestAssistantIndex;

            if (isUser) {
              return (
                <article
                  key={msg.id}
                  aria-label="Your message"
                  className="group flex flex-col items-end animate-igris-fade-up"
                >
                  {editingId === msg.id ? (
                    <div className="w-full max-w-[660px] rounded-2xl border border-[#3B82F6]/60 bg-[var(--bg-card)] p-3">
                      <textarea
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        rows={3}
                        autoFocus
                        aria-label="Edit your message"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmitEdit();
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        className="w-full resize-y bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] focus:outline-none"
                      />
                      <div className="mt-2.5 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSubmitEdit}
                          className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#3B82F6] cursor-pointer"
                        >
                          Save &amp; send
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="mb-2 flex max-w-[88%] flex-wrap justify-end gap-2 sm:max-w-[76%]">
                          {msg.attachments.map((att) => (
                            <img
                              key={att.id}
                              src={att.dataUrl}
                              alt={att.name}
                              className="max-h-52 rounded-xl border border-[var(--border-color)] object-cover"
                            />
                          ))}
                        </div>
                      )}

                      {msg.content && (
                        <div className="max-w-[88%] sm:max-w-[76%] rounded-2xl rounded-tr-sm border border-[var(--border-color)] bg-[var(--bg-user-msg)] px-4 py-3 text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
                          {msg.isImageRequest && (
                            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                              <ImageIcon className="h-3 w-3 text-[#DC2626]" aria-hidden="true" />
                              <span>Image prompt</span>
                            </div>
                          )}
                          {msg.content}
                        </div>
                      )}

                      <div className="mt-1.5 flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                        {showTimestamps && (
                          <span className="mr-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                            {formatMessageTime(msg.createdAt)}
                          </span>
                        )}
                        {msg.content && (
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            aria-label={copiedId === msg.id ? 'Message copied' : 'Copy message'}
                            title="Copy"
                            className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-3.5 w-3.5 text-[#60A5FA]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        {isLatestUser && !isStreaming && !msg.isImageRequest && (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(msg)}
                            aria-label="Edit latest message"
                            title="Edit message"
                            className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </article>
              );
            }

            // Assistant message
            return (
              <article
                key={msg.id}
                aria-label="IGRIS response"
                className="group flex items-start gap-3.5 animate-igris-fade-up"
              >
                <div className="mt-0.5 shrink-0">
                  <BrandMark size="sm" showWordmark={false} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="font-display text-xs font-semibold tracking-[0.12em] text-[var(--text-primary)]">
                      IGRIS
                    </span>
                    {showTimestamps && (
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        · {formatMessageTime(msg.createdAt)}
                      </span>
                    )}
                  </div>

                  {msg.error ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#7F1D1D] bg-[#7F1D1D]/15 px-4 py-3 text-sm text-[var(--text-primary)]"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          {getErrorHeading(msg.error.code) && (
                            <p className="mb-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#FECACA]">
                              {getErrorHeading(msg.error.code)}
                            </p>
                          )}
                          <p className="leading-relaxed text-[#FCA5A5]">{msg.error.message}</p>
                          {msg.error.retryable && !isStreaming && (
                            <button
                              type="button"
                              onClick={onRetryFailedMessage}
                              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DC2626]/50 bg-[#7F1D1D]/30 px-3 py-1.5 text-xs font-medium text-[#F1F5F9] transition-colors hover:bg-[#DC2626]/30 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Retry</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : msg.generatedImage ? (
                    <div className="space-y-2.5">
                      <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] max-w-lg">
                        <img
                          src={msg.generatedImage.dataUrl}
                          alt={msg.generatedImage.prompt}
                          className="block w-full object-contain"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadImage(
                              msg.generatedImage!.dataUrl,
                              msg.generatedImage!.mimeType,
                              msg.generatedImage!.prompt
                            )
                          }
                          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download</span>
                        </button>
                        {isLatestAssistant && !isStreaming && (
                          <button
                            type="button"
                            onClick={onRegenerate}
                            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Regenerate</span>
                          </button>
                        )}
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {msg.generatedImage.aspectRatio} · {msg.generatedImage.mimeType.replace('image/', '').toUpperCase()}
                        </span>
                      </div>
                    </div>
                  ) : msg.content ? (
                    <MarkdownMessage content={msg.content} />
                  ) : isThisStreaming ? (
                    <div
                      aria-label={msg.isImageRequest ? 'Creating image' : 'Generating response'}
                      className="flex items-center gap-1.5 py-2"
                    >
                      <span className="h-2 w-2 rounded-full bg-[#3B82F6] animate-igris-dot-1" />
                      <span className="h-2 w-2 rounded-full bg-[#60A5FA] animate-igris-dot-2" />
                      <span className="h-2 w-2 rounded-full bg-[#DC2626] animate-igris-dot-3" />
                      <span className="ml-2 text-xs text-[var(--text-muted)]">
                        {msg.isImageRequest ? 'Creating image…' : 'Thinking…'}
                      </span>
                    </div>
                  ) : null}

                  {/* Assistant text message actions */}
                  {!isThisStreaming && msg.content && !msg.generatedImage && (
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        aria-label={copiedId === msg.id ? 'Response copied' : 'Copy response'}
                        title="Copy response"
                        className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#60A5FA]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {isLatestAssistant && !isStreaming && (
                        <button
                          type="button"
                          onClick={onRegenerate}
                          aria-label="Regenerate response"
                          title="Regenerate"
                          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Regenerate</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          <div ref={bottomSentinelRef} className="h-2" />
        </div>
      </div>

      {!isNearBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest message"
          className="absolute bottom-4 left-1/2 z-10 inline-flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-lg shadow-black/40 transition-colors hover:border-[#3B82F6] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

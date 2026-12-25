import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { useEffect } from 'react';
import { BrandMark } from './BrandMark.tsx';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  isIOS: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  onTriggerInstall: () => void;
}

export function PWAInstallModal({
  isOpen,
  onClose,
  isIOS,
  isInstallable,
  isInstalled,
  onTriggerInstall,
}: PWAInstallModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 shadow-2xl shadow-black/50 animate-igris-fade-up">
        <div className="flex items-start justify-between gap-3">
          <BrandMark size="sm" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2
          id="install-modal-title"
          className="mt-4 text-lg font-semibold text-[var(--text-primary)]"
        >
          Install IGRIS App
        </h2>

        {isInstalled ? (
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            IGRIS is already installed and running as a standalone app on this device.
          </p>
        ) : isInstallable ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              Install IGRIS on your home screen or desktop for faster launches, a full standalone
              window, and offline access to your saved conversations.
            </p>
            <button
              type="button"
              onClick={() => {
                onTriggerInstall();
                onClose();
              }}
              className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-sm font-semibold text-white transition-colors hover:bg-[#3B82F6] cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Install Igris</span>
            </button>
          </>
        ) : isIOS ? (
          <div className="mt-3 space-y-3 text-sm text-[var(--text-secondary)]">
            <div className="flex items-center gap-2 text-[var(--text-primary)] font-medium">
              <Smartphone className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <span>Safari on iPhone or iPad</span>
            </div>
            <ol className="list-decimal space-y-2 pl-5 leading-relaxed">
              <li>
                Tap the <strong className="text-[var(--text-primary)]">Share</strong> icon{' '}
                <Share className="inline h-3.5 w-3.5 align-text-bottom text-[#60A5FA]" aria-hidden="true" />{' '}
                in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and select{' '}
                <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
              </li>
              <li>
                Confirm by tapping <strong className="text-[var(--text-primary)]">Add</strong>.
              </li>
            </ol>
          </div>
        ) : (
          <div className="mt-3 space-y-3 text-sm text-[var(--text-secondary)]">
            <div className="flex items-center gap-2 text-[var(--text-primary)] font-medium">
              <Monitor className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <span>Desktop &amp; Android Browsers</span>
            </div>
            <ol className="list-decimal space-y-2 pl-5 leading-relaxed">
              <li>
                Open this app over <strong className="text-[var(--text-primary)]">HTTPS</strong> in
                Chrome, Edge, or Brave.
              </li>
              <li>
                Click the <strong className="text-[var(--text-primary)]">Install</strong> icon in
                the address bar, or open the browser menu and select{' '}
                <strong className="text-[var(--text-primary)]">Install app</strong> /{' '}
                <strong className="text-[var(--text-primary)]">Add to Home screen</strong>.
              </li>
            </ol>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-5 h-10 w-full rounded-xl border border-[var(--border-color)] text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}

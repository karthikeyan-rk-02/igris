import {
  Camera,
  Check,
  Database,
  Download,
  Info,
  Keyboard,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Smartphone,
  Sun,
  Trash2,
  UserCircle,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { AppSettings, ModelOption, PublicModelId, ThemeMode } from '../types/chat.ts';
import { BrandMark } from './BrandMark.tsx';
import { UserAvatar } from './UserAvatar.tsx';

type SettingsTab = 'account' | 'general' | 'data' | 'shortcuts' | 'pwa' | 'about';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  displayName?: string;
  avatarUrl: string | null;
  onEditProfilePicture: () => void;
  onSignOut: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  models: ModelOption[];
  isConfigured: boolean;
  imageGenerationAvailable: boolean;
  totalConversations: number;
  totalMessages: number;
  onExportData: () => void;
  onRequestClearAll: () => void;
  pwaState: {
    isInstallable: boolean;
    isInstalled: boolean;
    isIOS: boolean;
    install: () => Promise<boolean>;
  };
  onOpenInstallGuide: () => void;
}

const THEMES: Array<{ id: ThemeMode; label: string; desc: string; icon: typeof Moon }> = [
  { id: 'dark', label: 'Shadow Navy', desc: 'Signature dark navy', icon: Moon },
  { id: 'midnight', label: 'Midnight', desc: 'Deeper obsidian tone', icon: Monitor },
  { id: 'light', label: 'Daylight', desc: 'Crisp light workspace', icon: Sun },
];

export function SettingsModal({
  isOpen,
  onClose,
  user,
  displayName,
  avatarUrl,
  onEditProfilePicture,
  onSignOut,
  settings,
  onUpdateSettings,
  models,
  isConfigured,
  imageGenerationAvailable,
  totalConversations,
  totalMessages,
  onExportData,
  onRequestClearAll,
  pwaState,
  onOpenInstallGuide,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('account');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Palette }> = [
    { id: 'account', label: 'Account', icon: UserCircle },
    { id: 'general', label: 'Appearance', icon: Palette },
    { id: 'data', label: 'Data', icon: Database },
    { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
    { id: 'pwa', label: 'App & PWA', icon: Smartphone },
    { id: 'about', label: 'About', icon: Info },
  ];

  const userDisplayName =
    displayName || user?.displayName || (user?.email ? user.email.split('@')[0] : 'Commander');
  const userEmail = user?.email || '';

  const activeDefaultLabel =
    models.find((m) => m.id === settings.defaultModel)?.name ?? 'Recommended';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl shadow-black/60 animate-igris-fade-up">
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 id="settings-modal-title" className="text-[15px] font-semibold text-[var(--text-primary)]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            aria-label="Settings sections"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border-subtle)] p-2 sm:w-44 sm:flex-col sm:border-b-0 sm:border-r sm:p-3"
          >
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="igris-scroll flex-1 overflow-y-auto p-5">
            {tab === 'account' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Profile Picture
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Customize the avatar displayed across your sidebar, profile menu, and account
                    settings on all signed-in devices.
                  </p>

                  <div className="mt-4 flex flex-col items-start gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEditProfilePicture();
                      }}
                      aria-label="Edit profile picture"
                      className="group relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
                    >
                      <UserAvatar src={avatarUrl} alt={userDisplayName} size="lg" />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/55 opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <Camera className="h-4 w-4 text-white" />
                      </span>
                    </button>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {userDisplayName}
                      </p>
                      {userEmail && (
                        <p className="truncate text-xs text-[var(--text-muted)]">{userEmail}</p>
                      )}
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        {avatarUrl
                          ? 'Custom profile picture synced across devices'
                          : 'Using default IGRIS avatar'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEditProfilePicture();
                      }}
                      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit Profile Picture</span>
                    </button>
                  </div>
                </div>

                {user && (
                  <div className="border-t border-[var(--border-subtle)] pt-5">
                    <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Session
                    </h3>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Signed in as {userEmail || userDisplayName}. Your chats and avatar remain
                      safely saved in your account when you sign out.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSignOut();
                      }}
                      className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-[#7F1D1D] bg-[#7F1D1D]/20 px-3.5 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#DC2626]/25 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'general' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Theme</h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Choose the surface tone for your workspace.
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {THEMES.map((t) => {
                      const Icon = t.icon;
                      const selected = settings.theme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onUpdateSettings({ theme: t.id })}
                          className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#3B82F6] bg-[#2563EB]/10'
                              : 'border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[#3B82F6]/50'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <Icon className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                            {selected && <Check className="h-3.5 w-3.5 text-[#3B82F6]" />}
                          </div>
                          <span className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                            {t.label}
                          </span>
                          <span className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {t.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-5">
                  <label
                    htmlFor="default-model-select"
                    className="block text-[13.5px] font-semibold text-[var(--text-primary)]"
                  >
                    Default Mode
                  </label>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Used whenever you start a new conversation.
                  </p>
                  <select
                    id="default-model-select"
                    value={settings.defaultModel}
                    onChange={(e) =>
                      onUpdateSettings({ defaultModel: e.target.value as PublicModelId })
                    }
                    className="mt-2.5 h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 text-[13.5px] text-[var(--text-primary)] focus:border-[#3B82F6] focus:outline-none"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-3.5 border-t border-[var(--border-subtle)] pt-5">
                  <ToggleRow
                    label="Send with Enter"
                    description="Press Enter to send, Shift + Enter for a new line."
                    checked={settings.sendOnEnter}
                    onChange={(checked) => onUpdateSettings({ sendOnEnter: checked })}
                  />
                  <ToggleRow
                    label="Show timestamps"
                    description="Display message time next to user and assistant turns."
                    checked={settings.showTimestamps}
                    onChange={(checked) => onUpdateSettings({ showTimestamps: checked })}
                  />
                  <ToggleRow
                    label="Compact spacing"
                    description="Tighten vertical spacing between conversation messages."
                    checked={settings.compactMessages}
                    onChange={(checked) => onUpdateSettings({ compactMessages: checked })}
                  />
                  <ToggleRow
                    label="Reduce motion"
                    description="Disable subtle aura and entrance transitions."
                    checked={settings.reducedMotion}
                    onChange={(checked) => onUpdateSettings({ reducedMotion: checked })}
                  />
                </div>
              </div>
            )}

            {tab === 'data' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Cloud Sync Summary
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Your conversations are stored securely in Cloud Firestore under your account and
                    synchronized automatically across devices. Offline edits are queued and synced
                    when you reconnect.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3.5">
                      <div className="text-xs text-[var(--text-muted)]">Conversations</div>
                      <div className="mt-1 text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {totalConversations}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3.5">
                      <div className="text-xs text-[var(--text-muted)]">Messages</div>
                      <div className="mt-1 text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {totalMessages}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-5 sm:flex-row">
                  <button
                    type="button"
                    onClick={onExportData}
                    disabled={totalConversations === 0}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Export chat history (JSON)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestClearAll();
                    }}
                    disabled={totalConversations === 0}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#7F1D1D] bg-[#7F1D1D]/20 px-4 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#DC2626]/25 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Delete all cloud chats</span>
                  </button>
                </div>
              </div>
            )}

            {tab === 'shortcuts' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Keyboard Shortcuts
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Navigate and command IGRIS efficiently from the keyboard.
                  </p>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                  {[
                    { keys: 'Enter', action: 'Send command' },
                    { keys: 'Shift + Enter', action: 'Insert new line' },
                    { keys: 'Ctrl / Cmd + V', action: 'Paste image attachment' },
                    { keys: 'Escape', action: 'Close menus, dialogs, or cancel edits' },
                  ].map((item) => (
                    <div
                      key={item.keys}
                      className="flex items-center justify-between px-4 py-3 text-xs"
                    >
                      <span className="text-[var(--text-secondary)]">{item.action}</span>
                      <kbd className="rounded-md border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)]">
                        {item.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'pwa' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Progressive Web App
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Install IGRIS as a standalone app. Your interface shell and saved conversations
                    remain accessible offline, while live AI requests require an internet
                    connection.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Installation status</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {pwaState.isInstalled
                        ? 'Installed (standalone)'
                        : pwaState.isInstallable
                          ? 'Ready to install'
                          : 'Manual install available'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Assistant service</span>
                    <span
                      className={`font-medium ${
                        isConfigured ? 'text-[#60A5FA]' : 'text-[#FCA5A5]'
                      }`}
                    >
                      {isConfigured ? 'Connected' : 'Configuration needed'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Image generation</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {imageGenerationAvailable ? 'Enabled' : 'Not enabled on server'}
                    </span>
                  </div>
                </div>

                {!pwaState.isInstalled && (
                  <button
                    type="button"
                    onClick={() => {
                      if (pwaState.isInstallable) {
                        pwaState.install();
                      } else {
                        onOpenInstallGuide();
                      }
                    }}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] cursor-pointer"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{pwaState.isInstallable ? 'Install Igris' : 'View install instructions'}</span>
                  </button>
                )}
              </div>
            )}

            {tab === 'about' && (
              <div className="space-y-4">
                <BrandMark size="md" />
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  IGRIS — The Shadow Commander is an independent conversational AI assistant
                  designed for fast reasoning, clear answers, image understanding, and offline-ready
                  access across desktop and mobile.
                </p>
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 text-xs text-[var(--text-secondary)] space-y-2">
                  <div className="flex justify-between">
                    <span>Default mode</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {activeDefaultLabel}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Response delivery</span>
                    <span className="text-[var(--text-primary)]">Real-time streaming</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Image uploads</span>
                    <span className="text-[var(--text-primary)]">PNG, JPEG, WebP</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Cloud storage</span>
                    <span className="text-[var(--text-primary)]">Cloud Firestore (UID-isolated)</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-[13.5px] font-medium text-[var(--text-primary)]">{label}</div>
        <div className="text-xs text-[var(--text-muted)]">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer ${
          checked ? 'bg-[#2563EB]' : 'bg-[var(--border-color)]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

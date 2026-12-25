import {
  Camera,
  Check,
  Cloud,
  CloudOff,
  Download,
  Loader2,
  LogOut,
  MessageSquare,
  MoreVertical,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { Conversation, ConversationGroup } from '../types/chat.ts';
import { BrandMark } from './BrandMark.tsx';
import { UserAvatar } from './UserAvatar.tsx';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error';

interface SidebarProps {
  isOpen: boolean;
  isMobile: boolean;
  onClose: () => void;
  groups: ConversationGroup[];
  activeConversationId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onRequestDeleteConversation: (conversation: Conversation) => void;
  onOpenSettings: () => void;
  showInstallButton: boolean;
  onInstallClick: () => void;
  totalConversations: number;
  user: FirebaseUser | null;
  displayName?: string;
  avatarUrl: string | null;
  syncStatus: SyncStatus;
  loadingChats: boolean;
  onEditProfilePicture: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  isOpen,
  isMobile,
  onClose,
  groups,
  activeConversationId,
  searchQuery,
  onSearchChange,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onRequestDeleteConversation,
  onOpenSettings,
  showInstallButton,
  onInstallClick,
  totalConversations,
  user,
  displayName,
  avatarUrl,
  syncStatus,
  loadingChats,
  onEditProfilePicture,
  onSignOut,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const editInputRef = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [accountMenuOpen]);

  const userDisplayName =
    displayName ||
    user?.displayName ||
    (user?.email ? user.email.split('@')[0] : 'Local Workspace');
  const userEmail = user?.email || '';

  const startEditing = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitEditing = () => {
    if (!editingId) return;
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameConversation(editingId, trimmed);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const sidebarContent = (
    <aside
      aria-label="Conversation history sidebar"
      className="flex h-full w-[272px] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-[var(--text-primary)] select-none"
    >
      {/* Top branding + collapse */}
      <div className="flex h-14 shrink-0 items-center justify-between px-3.5 pt-safe">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onClose();
          }}
          aria-label="IGRIS home, start new chat"
          className="rounded-lg py-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          <BrandMark size="sm" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close sidebar"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          {isMobile ? <X className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </button>
      </div>

      {/* New Chat & Search */}
      <div className="shrink-0 space-y-2.5 px-3 pb-3 pt-1">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onClose();
          }}
          className="flex h-10 w-full items-center gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[#3B82F6]/60 hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          <Plus className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
          <span className="whitespace-nowrap">New chat</span>
        </button>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="h-9 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] pl-9 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[#3B82F6] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable conversation history */}
      <nav
        aria-label="Saved conversations"
        className="igris-scroll flex-1 overflow-y-auto px-2.5 pb-4"
      >
        {loadingChats && groups.length === 0 ? (
          <div className="px-3 py-10 text-center" role="status" aria-label="Loading conversations">
            <Loader2 className="mx-auto mb-2.5 h-5 w-5 animate-spin text-[#60A5FA]" />
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Loading your chats…
            </p>
          </div>
        ) : groups.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare
              className="mx-auto mb-2.5 h-6 w-6 text-[var(--text-muted)] opacity-60"
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {searchQuery ? 'No matching chats' : 'No saved chats yet'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {searchQuery
                ? 'Try a different keyword.'
                : user
                  ? 'Start a conversation to sync it across your devices.'
                  : 'Start a conversation to save it locally.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  {group.label}
                </div>
                <ul className="space-y-0.5">
                  {group.conversations.map((conv) => {
                    const isActive = conv.id === activeConversationId;
                    const isEditing = editingId === conv.id;

                    return (
                      <li key={conv.id} className="group relative">
                        {isEditing ? (
                          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-2 py-1.5 border border-[#3B82F6]/60">
                            <input
                              ref={editInputRef}
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitEditing();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditing();
                                }
                              }}
                              onBlur={commitEditing}
                              aria-label={`Rename conversation ${conv.title}`}
                              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
                            />
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={commitEditing}
                              aria-label="Save title"
                              className="rounded p-1 text-[#60A5FA] hover:bg-white/10 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={cancelEditing}
                              aria-label="Cancel rename"
                              className="rounded p-1 text-[var(--text-secondary)] hover:bg-white/10 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div
                            className={`flex items-center rounded-lg transition-colors ${
                              isActive
                                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectConversation(conv.id);
                                if (isMobile) onClose();
                              }}
                              aria-current={isActive ? 'page' : undefined}
                              className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-2.5 pr-1 text-left text-[13px] leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-lg cursor-pointer"
                            >
                              <span className="truncate">{conv.title}</span>
                            </button>

                            <div
                              className={`flex shrink-0 items-center gap-0.5 pr-1.5 transition-opacity ${
                                isActive
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => startEditing(conv)}
                                aria-label={`Rename "${conv.title}"`}
                                title="Rename"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDeleteConversation(conv)}
                                aria-label={`Delete "${conv.title}"`}
                                title="Delete"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[#7F1D1D]/40 hover:text-[#DC2626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Bottom utility section */}
      <div className="shrink-0 space-y-1.5 border-t border-[var(--border-color)] p-2.5 pb-safe">
        {showInstallButton && (
          <button
            type="button"
            onClick={onInstallClick}
            className="flex h-10 w-full items-center gap-2.5 rounded-lg bg-[#2563EB]/15 px-3 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Install Igris</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            if (isMobile) onClose();
          }}
          className="flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Settings</span>
        </button>

        <div ref={accountMenuRef} className="relative">
          {accountMenuOpen && user && (
            <div
              role="menu"
              aria-label="Account menu"
              className="absolute bottom-full left-0 right-0 z-30 mb-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-1.5 shadow-2xl shadow-black/55 animate-igris-fade-up"
            >
              <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-2.5 py-2.5">
                <UserAvatar
                  src={avatarUrl}
                  alt={userDisplayName}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {userDisplayName}
                  </p>
                  {userEmail && (
                    <p className="truncate text-[11px] text-[var(--text-muted)]">{userEmail}</p>
                  )}
                  <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                    {syncStatus === 'syncing' ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin text-[#60A5FA]" />
                        <span className="text-[#60A5FA]">Syncing to cloud…</span>
                      </>
                    ) : syncStatus === 'offline' ? (
                      <>
                        <CloudOff className="h-3 w-3 text-amber-400" />
                        <span className="text-amber-300">Offline · changes queued</span>
                      </>
                    ) : syncStatus === 'error' ? (
                      <>
                        <CloudOff className="h-3 w-3 text-[#DC2626]" />
                        <span className="text-[#FCA5A5]">Sync issue</span>
                      </>
                    ) : (
                      <>
                        <Cloud className="h-3 w-3 text-emerald-400" />
                        <span className="text-emerald-300">Synced across devices</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onEditProfilePicture();
                  if (isMobile) onClose();
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5 text-[#60A5FA]" />
                <span>Edit Profile Picture</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onOpenSettings();
                  if (isMobile) onClose();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#FCA5A5] hover:bg-[#7F1D1D]/30 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-lg px-1.5 py-1 transition-colors hover:bg-[var(--bg-secondary)]">
            <button
              type="button"
              onClick={() => {
                if (!user) return;
                setAccountMenuOpen(false);
                onEditProfilePicture();
                if (isMobile) onClose();
              }}
              aria-label="Edit profile picture"
              title="Edit Profile Picture"
              className={`group/avatar relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                user ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <UserAvatar src={avatarUrl} alt={userDisplayName} size="sm" />
              {user && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/55 opacity-0 transition-opacity group-hover/avatar:opacity-100"
                >
                  <Camera className="h-3.5 w-3.5 text-white" />
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => user && setAccountMenuOpen((prev) => !prev)}
              aria-label="Open account menu"
              aria-expanded={accountMenuOpen}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                user ? 'cursor-pointer' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {userDisplayName}
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                  {totalConversations} {totalConversations === 1 ? 'chat' : 'chats'}
                  {user ? ' · Cloud' : ' saved'}
                </p>
              </div>

              {user && (
                <MoreVertical
                  className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );

  // Mobile slide-over drawer
  if (isMobile) {
    return (
      <>
        <div
          aria-hidden="true"
          onClick={onClose}
          className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ${
            isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        />
        <div
          className={`fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-out ${
            isOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {sidebarContent}
        </div>
      </>
    );
  }

  // Desktop collapsible rail
  return (
    <div
      className={`shrink-0 overflow-hidden transition-[width] duration-200 ease-out ${
        isOpen ? 'w-[272px]' : 'w-0'
      }`}
    >
      {sidebarContent}
    </div>
  );
}

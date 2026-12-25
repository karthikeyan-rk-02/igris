import {
  PanelLeft,
  PanelLeftOpen,
  Settings,
  SquarePen,
  WifiOff,
} from 'lucide-react';
import type { ModelOption, PublicModelId } from '../types/chat.ts';
import { ModelSelector } from './ModelSelector.tsx';

interface TopBarProps {
  title: string;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  models: ModelOption[];
  selectedModel: PublicModelId;
  onSelectModel: (modelId: PublicModelId) => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  isOnline: boolean;
  isStreaming: boolean;
}

export function TopBar({
  title,
  isSidebarOpen,
  onToggleSidebar,
  models,
  selectedModel,
  onSelectModel,
  onNewChat,
  onOpenSettings,
  isOnline,
  isStreaming,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/92 px-3 backdrop-blur-md sm:px-4 pt-safe">
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={isSidebarOpen ? 'Collapse sidebar' : 'Open sidebar'}
          aria-expanded={isSidebarOpen}
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer ${
            isSidebarOpen ? 'lg:hidden' : ''
          }`}
        >
          {isSidebarOpen ? (
            <PanelLeft className="h-[19px] w-[19px]" />
          ) : (
            <PanelLeftOpen className="h-[19px] w-[19px]" />
          )}
        </button>

        <ModelSelector
          models={models}
          selectedModel={selectedModel}
          onSelect={onSelectModel}
          disabled={isStreaming}
        />

        {title && title !== 'New chat' && (
          <div className="hidden items-center gap-2 md:flex min-w-0">
            <span className="text-[var(--border-color)]" aria-hidden="true">/</span>
            <h1 className="max-w-[240px] lg:max-w-[360px] truncate text-[13px] font-medium text-[var(--text-secondary)]">
              {title}
            </h1>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {!isOnline && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 mr-1.5 whitespace-nowrap"
          >
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Offline</span>
          </span>
        )}

        <button
          type="button"
          onClick={onNewChat}
          aria-label="New chat"
          title="New chat"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          <SquarePen className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings"
          title="Settings"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          <Settings className="h-[18px] w-[18px]" />
        </button>
      </div>
    </header>
  );
}

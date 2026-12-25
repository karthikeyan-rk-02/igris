import { AlertTriangle, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Composer } from './components/Composer.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { MessageList } from './components/MessageList.tsx';
import { ProfilePictureModal } from './components/ProfilePictureModal.tsx';
import { PWAInstallModal } from './components/PWAInstallModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SplashScreen } from './components/SplashScreen.tsx';
import { TopBar } from './components/TopBar.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { useAuth } from './contexts/AuthContext.tsx';
import { useChatApp } from './hooks/useChatApp.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { usePWAInstall } from './hooks/usePWAInstall.ts';
import type { Conversation } from './types/chat.ts';
import { countTotalMessages } from './utils/chatHelpers.ts';

export default function App() {
  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  const auth = useAuth();
  const chat = useChatApp(isOnline, auth.user);

  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [conversationToDelete, setConversationToDelete] = useState<Conversation | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 320);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const update = (matches: boolean) => {
      setIsMobile(matches);
      if (matches) {
        setSidebarOpen(false);
      }
    };
    update(mq.matches);
    const listener = (e: MediaQueryListEvent) => update(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  const handleInstallAction = () => {
    if (pwa.isInstallable) {
      void pwa.install();
    } else {
      setInstallModalOpen(true);
    }
  };

  if (!auth.authReady || !chat.hydrated || showSplash) {
    return <SplashScreen />;
  }

  // Gate cloud workspace behind Firebase Authentication
  if (!auth.isAuthenticated) {
    return <AuthScreen />;
  }

  const totalMessages = countTotalMessages(chat.conversations);
  const hasMessages = Boolean(chat.activeConversation && chat.activeConversation.messages.length > 0);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-main)] text-[var(--text-primary)]">
      <Sidebar
        isOpen={sidebarOpen}
        isMobile={isMobile}
        onClose={() => setSidebarOpen(false)}
        groups={chat.groupedConversations}
        activeConversationId={chat.activeConversationId}
        searchQuery={chat.searchQuery}
        onSearchChange={chat.setSearchQuery}
        onSelectConversation={chat.selectConversation}
        onNewChat={chat.startNewChat}
        onRenameConversation={chat.renameConversation}
        onRequestDeleteConversation={(conv) => setConversationToDelete(conv)}
        onOpenSettings={() => setSettingsOpen(true)}
        showInstallButton={!pwa.isInstalled}
        onInstallClick={handleInstallAction}
        totalConversations={chat.conversations.length}
        user={auth.user}
        displayName={auth.profile?.displayName}
        avatarUrl={auth.avatarUrl}
        syncStatus={chat.syncStatus}
        loadingChats={chat.loadingChats}
        onEditProfilePicture={() => setProfileModalOpen(true)}
        onSignOut={() => setConfirmSignOut(true)}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-main)]">
        <TopBar
          title={chat.activeConversation?.title ?? 'New chat'}
          isSidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          models={chat.models}
          selectedModel={chat.selectedModel}
          onSelectModel={chat.handleSelectModel}
          onNewChat={chat.startNewChat}
          onOpenSettings={() => setSettingsOpen(true)}
          isOnline={isOnline}
          isStreaming={chat.isStreaming}
        />

        {chat.syncError && (
          <div
            role="alert"
            className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#7F1D1D] bg-[#7F1D1D]/20 px-3.5 py-2 text-xs text-[#FCA5A5] sm:mx-6"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span className="leading-snug">{chat.syncError}</span>
            </div>
            <button
              type="button"
              onClick={chat.dismissSyncError}
              aria-label="Dismiss sync error"
              className="rounded p-0.5 hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {chat.loadingMessages && chat.activeConversationId ? (
          <div
            role="status"
            aria-label="Loading messages"
            className="flex flex-1 flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)]"
          >
            <Loader2 className="h-5 w-5 animate-spin text-[#60A5FA]" />
            <span>Syncing conversation…</span>
          </div>
        ) : hasMessages && chat.activeConversation ? (
          <MessageList
            messages={chat.activeConversation.messages}
            isStreaming={chat.isStreaming}
            streamingMessageId={chat.streamingMessageId}
            showTimestamps={chat.settings.showTimestamps}
            compactMessages={chat.settings.compactMessages}
            onRegenerate={chat.regenerateLatest}
            onEditLatestUserMessage={chat.editLatestUserMessage}
            onRetryFailedMessage={chat.regenerateLatest}
          />
        ) : (
          <div className="igris-scroll flex-1 overflow-y-auto">
            <WelcomeScreen
              onSelectSuggestion={(prompt) => void chat.sendMessage(prompt)}
              isConfigured={chat.isConfigured}
            />
          </div>
        )}

        <Composer
          value={chat.draft}
          onChange={chat.handleDraftChange}
          onSend={() => void chat.sendMessage()}
          onStop={chat.stopGeneration}
          isStreaming={chat.isStreaming}
          isOnline={isOnline}
          sendOnEnter={chat.settings.sendOnEnter}
          offlineNotice={chat.offlineNotice}
          attachments={chat.attachments}
          onAddAttachments={chat.addAttachments}
          onRemoveAttachment={chat.removeAttachment}
          imageMode={chat.imageMode}
          onToggleImageMode={chat.setImageMode}
          aspectRatio={chat.aspectRatio}
          onAspectRatioChange={chat.setAspectRatio}
          imageGenerationAvailable={chat.imageGenerationAvailable}
        />
      </main>

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        user={auth.user}
        displayName={auth.profile?.displayName}
        avatarUrl={auth.avatarUrl}
        onEditProfilePicture={() => setProfileModalOpen(true)}
        onSignOut={() => setConfirmSignOut(true)}
        settings={chat.settings}
        onUpdateSettings={chat.updateSettings}
        models={chat.models}
        isConfigured={chat.isConfigured}
        imageGenerationAvailable={chat.imageGenerationAvailable}
        totalConversations={chat.conversations.length}
        totalMessages={totalMessages}
        onExportData={chat.exportHistoryJson}
        onRequestClearAll={() => setConfirmClearAll(true)}
        pwaState={pwa}
        onOpenInstallGuide={() => setInstallModalOpen(true)}
      />

      {auth.user && (
        <ProfilePictureModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          user={auth.user}
          displayName={
            auth.profile?.displayName ||
            auth.user.displayName ||
            (auth.user.email ? auth.user.email.split('@')[0] : 'Commander')
          }
          currentAvatarUrl={auth.avatarUrl}
          currentStoragePath={auth.profile?.photoStoragePath}
          onAvatarUpdated={auth.applyAvatarChange}
        />
      )}

      <PWAInstallModal
        isOpen={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        isIOS={pwa.isIOS}
        isInstallable={pwa.isInstallable}
        isInstalled={pwa.isInstalled}
        onTriggerInstall={() => void pwa.install()}
      />

      <ConfirmDialog
        isOpen={Boolean(conversationToDelete)}
        title="Delete conversation?"
        description={
          conversationToDelete
            ? `"${conversationToDelete.title}" and all of its messages will be permanently deleted from your cloud account across all devices.`
            : ''
        }
        confirmLabel="Delete"
        onCancel={() => setConversationToDelete(null)}
        onConfirm={() => {
          if (conversationToDelete) {
            chat.deleteConversation(conversationToDelete.id);
          }
          setConversationToDelete(null);
        }}
      />

      <ConfirmDialog
        isOpen={confirmClearAll}
        title="Delete all synced chats?"
        description="This permanently deletes every conversation in your cloud account across all devices. This action cannot be undone."
        confirmLabel="Delete all"
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={() => {
          chat.clearAllHistory();
          setConfirmClearAll(false);
        }}
      />

      <ConfirmDialog
        isOpen={confirmSignOut}
        title="Sign out of IGRIS?"
        description="Your conversations stay safely saved in your account and will reload automatically the next time you sign in."
        confirmLabel="Sign out"
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          chat.stopGeneration();
          void auth.logout();
        }}
      />
    </div>
  );
}

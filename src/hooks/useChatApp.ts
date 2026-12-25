import type { User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SyncStatus } from '../components/Sidebar.tsx';
import {
  fetchAvailableModels,
  generateConversationTitle,
  requestImageGeneration,
  streamChatCompletion,
} from '../services/api.ts';
import { auth } from '../services/firebase.ts';
import {
  clearAllConversationsFromCloud,
  deleteConversationFromCloud,
  formatFirestoreError,
  getUserLastActiveConversationId,
  mergeUniqueMessages,
  pruneMessagesInCloud,
  renameConversationInCloud,
  saveConversationMeta,
  saveMessageToCloud,
  setUserLastActiveConversationId,
  subscribeConversationMessages,
  subscribeConversations,
} from '../services/firestoreChat.ts';
import { DEFAULT_SETTINGS, storageRepo } from '../services/storage.ts';
import type {
  AppSettings,
  Conversation,
  ImageAspectRatio,
  Message,
  MessageAttachment,
  ModelOption,
  PublicModelId,
} from '../types/chat.ts';
import {
  createId,
  deriveQuickTitle,
  filterConversations,
  groupConversationsByDate,
  sortConversations,
} from '../utils/chatHelpers.ts';

const FALLBACK_MODELS: ModelOption[] = [
  {
    id: 'recommended',
    name: 'Recommended',
    description: 'Fast, intelligent and balanced for everyday conversations, writing and coding.',
    isDefault: true,
  },
  {
    id: 'reasoning',
    name: 'Reasoning',
    description: 'Designed for deeper analysis, complex problems and challenging questions.',
  },
];

const NEW_CHAT_DRAFT_KEY = '__new__';

export function useChatApp(isOnline: boolean, user: User | null) {
  const uid = user?.uid ?? null;

  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const [loadingChats, setLoadingChats] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [syncError, setSyncError] = useState<string | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messagesByConvId, setMessagesByConvId] = useState<Record<string, Message[]>>({});
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [models, setModels] = useState<ModelOption[]>(FALLBACK_MODELS);
  const [isConfigured, setIsConfigured] = useState(true);
  const [imageGenerationAvailable, setImageGenerationAvailable] = useState(true);
  const [selectedModel, setSelectedModel] = useState<PublicModelId>(DEFAULT_SETTINGS.defaultModel);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [imageMode, setImageMode] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>('1:1');
  const [searchQuery, setSearchQuery] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);

  const [convReadyTick, setConvReadyTick] = useState(0);

  const abortControllerRef = useRef<AbortController | null>(null);
  const isStreamingRef = useRef(false);
  isStreamingRef.current = isStreaming;
  const streamingMessageIdRef = useRef<string | null>(null);
  streamingMessageIdRef.current = streamingMessageId;
  const restoredForUidRef = useRef<string | null>(null);
  const pendingConvCreatesRef = useRef<Set<string>>(new Set());
  const syncErrorSourceRef = useRef<'list' | 'messages' | 'write' | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = conversations;
  const messagesByConvIdRef = useRef<Record<string, Message[]>>({});
  messagesByConvIdRef.current = messagesByConvId;

  const draftKey = `${uid ?? 'anon'}:${activeConversationId ?? NEW_CHAT_DRAFT_KEY}`;

  // Hydrate UI preferences from local IndexedDB
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const storedSettings = await storageRepo.getSettings();
        if (!mounted) return;
        setSettings(storedSettings);
        setSelectedModel(storedSettings.defaultModel);
      } finally {
        if (mounted) setSettingsHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Load available IGRIS-branded models from backend
  useEffect(() => {
    let mounted = true;
    const loadModels = async () => {
      try {
        const data = await fetchAvailableModels();
        if (!mounted) return;
        if (Array.isArray(data.models) && data.models.length > 0) {
          setModels(data.models);
        }
        setIsConfigured(data.configured);
        setImageGenerationAvailable(Boolean(data.imageGenerationAvailable));
      } catch {
        // Keep last known models while offline
      }
    };
    if (isOnline) {
      void loadModels();
    }
    return () => {
      mounted = false;
    };
  }, [isOnline]);

  // Apply theme & reduced motion classes
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-midnight', 'reduced-motion');
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else if (settings.theme === 'midnight') {
      root.classList.add('dark', 'theme-midnight');
    }
    if (settings.reducedMotion) {
      root.classList.add('reduced-motion');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'light' ? '#F8FAFC' : settings.theme === 'midnight' ? '#04070F' : '#080D1A'
      );
    }
  }, [settings.theme, settings.reducedMotion]);

  useEffect(() => {
    if (isOnline) {
      if (offlineNotice) setOfflineNotice(null);
      setSyncStatus((prev) => (prev === 'offline' ? 'synced' : prev));
    } else {
      setSyncStatus('offline');
    }
  }, [isOnline, offlineNotice]);

  // Clear all in-memory user data immediately on logout / account switch so users never see each other's chats
  useEffect(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setStreamingMessageId(null);
    setConversations([]);
    setMessagesByConvId({});
    setActiveConversationId(null);
    setDraft('');
    setAttachments([]);
    setImageMode(false);
    setSearchQuery('');
    setSyncError(null);
    syncErrorSourceRef.current = null;
    pendingConvCreatesRef.current.clear();
    restoredForUidRef.current = null;

    if (!uid) {
      setLoadingChats(false);
      setLoadingMessages(false);
      setSyncStatus('synced');
      return;
    }

    // Wait for Firebase Auth readiness and verify UID match before subscribing
    setLoadingChats(true);
    setSyncStatus(isOnline ? 'syncing' : 'offline');

    let active = true;
    let unsubscribe: (() => void) | null = null;

    void auth.authStateReady().then(() => {
      if (!active) return;
      if (auth.currentUser?.uid !== uid) {
        setLoadingChats(false);
        setSyncStatus('error');
        syncErrorSourceRef.current = 'list';
        setSyncError(
          formatFirestoreError({
            code: 'permission-denied',
            operation: 'list',
            path: `users/${uid}/conversations`,
            expectedUid: uid,
            authUid: auth.currentUser?.uid ?? null,
          })
        );
        return;
      }

      unsubscribe = subscribeConversations(
        uid,
        (cloudList) => {
          if (!active) return;
          setConversations(sortConversations(cloudList));
          setLoadingChats(false);
          if (syncErrorSourceRef.current === 'list') {
            syncErrorSourceRef.current = null;
            setSyncError(null);
          }
          setSyncStatus(
            syncErrorSourceRef.current === 'write'
              ? 'error'
              : navigator.onLine
                ? 'synced'
                : 'offline'
          );

          // Restore the latest active conversation once after login/reopen
          if (restoredForUidRef.current !== uid) {
            restoredForUidRef.current = uid;
            if (cloudList.length > 0) {
              void getUserLastActiveConversationId(uid)
                .then((savedId) => {
                  if (!active) return;
                  const match =
                    savedId && cloudList.some((c) => c.id === savedId)
                      ? savedId
                      : cloudList[0].id;
                  setActiveConversationId(match);
                  const conv = cloudList.find((c) => c.id === match);
                  if (conv) setSelectedModel(conv.model);
                })
                .catch(() => {
                  if (!active) return;
                  setActiveConversationId(cloudList[0].id);
                  setSelectedModel(cloudList[0].model);
                });
            }
          }
        },
        (error) => {
          if (!active) return;
          setLoadingChats(false);
          setSyncStatus('error');
          syncErrorSourceRef.current = 'list';
          setSyncError(formatFirestoreError(error));
        }
      );
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [uid]);

  // Subscribe to real-time messages for the active conversation in Cloud Firestore
  useEffect(() => {
    if (!uid || !activeConversationId) {
      setLoadingMessages(false);
      return;
    }

    // Hold off subscribing to messages while the parent conversation doc is being created
    if (pendingConvCreatesRef.current.has(activeConversationId)) {
      setLoadingMessages(false);
      return;
    }

    let active = true;
    let unsubscribe: (() => void) | null = null;
    setLoadingMessages((messagesByConvIdRef.current[activeConversationId]?.length ?? 0) === 0);

    void auth.authStateReady().then(() => {
      if (!active || auth.currentUser?.uid !== uid) return;
      if (pendingConvCreatesRef.current.has(activeConversationId)) return;

      unsubscribe = subscribeConversationMessages(
        uid,
        activeConversationId,
        (cloudMessages) => {
          if (!active) return;
          setLoadingMessages(false);
          if (syncErrorSourceRef.current === 'messages') {
            syncErrorSourceRef.current = null;
            setSyncError(null);
          }
          setMessagesByConvId((prev) => {
            const existing = prev[activeConversationId] ?? [];
            // Avoid overwriting live streaming tokens before final cloud write finishes
            if (isStreamingRef.current) {
              const currentStreamId = streamingMessageIdRef.current;
              const streamingMsg = currentStreamId
                ? existing.find((m) => m.id === currentStreamId)
                : undefined;
              const merged = mergeUniqueMessages(
                cloudMessages,
                streamingMsg ? [streamingMsg] : []
              );
              return { ...prev, [activeConversationId]: merged };
            }
            // Deduplicate strictly by message ID and sort chronologically
            const deduped = mergeUniqueMessages([], cloudMessages);
            return { ...prev, [activeConversationId]: deduped };
          });
        },
        (error) => {
          if (!active) return;
          setLoadingMessages(false);
          setSyncStatus('error');
          syncErrorSourceRef.current = 'messages';
          setSyncError(formatFirestoreError(error));
        }
      );
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [uid, activeConversationId, convReadyTick]);

  // Load local draft whenever active conversation changes
  useEffect(() => {
    let mounted = true;
    void storageRepo.getDraft(draftKey).then((saved) => {
      if (mounted) setDraft(saved);
    });
    return () => {
      mounted = false;
    };
  }, [draftKey]);

  const handleDraftChange = useCallback(
    (value: string) => {
      setDraft(value);
      void storageRepo.saveDraft(draftKey, value);
    },
    [draftKey]
  );

  const addAttachments = useCallback((items: MessageAttachment[]) => {
    setAttachments((prev) => [...prev, ...items].slice(0, 3));
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const hydratedConversations = useMemo<Conversation[]>(
    () =>
      conversations.map((conv) => ({
        ...conv,
        messages: messagesByConvId[conv.id] ?? [],
      })),
    [conversations, messagesByConvId]
  );

  const activeConversation = useMemo(
    () => hydratedConversations.find((c) => c.id === activeConversationId) ?? null,
    [hydratedConversations, activeConversationId]
  );

  const groupedConversations = useMemo(() => {
    const filtered = filterConversations(hydratedConversations, searchQuery);
    return groupConversationsByDate(filtered);
  }, [hydratedConversations, searchQuery]);

  const reportSyncWriteError = useCallback((error: unknown) => {
    syncErrorSourceRef.current = 'write';
    setSyncStatus(navigator.onLine ? 'error' : 'offline');
    setSyncError(formatFirestoreError(error));
  }, []);

  const clearWriteSyncError = useCallback(() => {
    if (syncErrorSourceRef.current === 'write') {
      syncErrorSourceRef.current = null;
      setSyncError(null);
    }
  }, []);

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setStreamingMessageId(null);
  }, []);

  const startNewChat = useCallback(() => {
    stopGeneration();
    setActiveConversationId(null);
    setSelectedModel(settings.defaultModel);
    setAttachments([]);
    setImageMode(false);
    setOfflineNotice(null);
    if (uid) {
      void setUserLastActiveConversationId(uid, null).catch(() => {});
    }
  }, [settings.defaultModel, stopGeneration, uid]);

  const selectConversation = useCallback(
    (id: string) => {
      if (id === activeConversationId) return;
      stopGeneration();
      setActiveConversationId(id);
      setAttachments([]);
      setImageMode(false);
      setOfflineNotice(null);
      const target = conversationsRef.current.find((c) => c.id === id);
      if (target) {
        setSelectedModel(target.model);
      }
      if (uid) {
        void setUserLastActiveConversationId(uid, id).catch(() => {});
      }
    },
    [activeConversationId, stopGeneration, uid]
  );

  const upsertLocalConvMeta = useCallback((conv: Conversation) => {
    const metaOnly: Conversation = { ...conv, messages: [] };
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === metaOnly.id);
      const next = exists
        ? prev.map((c) => (c.id === metaOnly.id ? metaOnly : c))
        : [metaOnly, ...prev];
      return sortConversations(next);
    });
  }, []);

  const upsertLocalMessage = useCallback((conversationId: string, message: Message) => {
    setMessagesByConvId((prev) => {
      const current = prev[conversationId] ?? [];
      const merged = mergeUniqueMessages(current, [message]);
      return { ...prev, [conversationId]: merged };
    });
  }, []);

  const runImageGeneration = useCallback(
    async (
      currentUid: string,
      conversation: Conversation,
      prompt: string,
      ratio: ImageAspectRatio
    ) => {
      const assistantMessage: Message = {
        id: createId('msg'),
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        model: conversation.model,
        isImageRequest: true,
      };

      upsertLocalMessage(conversation.id, assistantMessage);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);
      setStreamingMessageId(assistantMessage.id);

      try {
        const result = await requestImageGeneration(prompt, ratio, controller.signal);
        const finalMessage: Message = result.ok
          ? {
              ...assistantMessage,
              generatedImage: {
                mimeType: result.data.mimeType,
                dataUrl: result.data.dataUrl,
                prompt: result.data.prompt,
                aspectRatio: result.data.aspectRatio,
              },
            }
          : {
              ...assistantMessage,
              error: {
                code: result.code,
                message: result.message,
                retryable: result.retryable,
              },
            };

        upsertLocalMessage(conversation.id, finalMessage);
        const now = Date.now();
        upsertLocalConvMeta({ ...conversation, updatedAt: now });

        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        try {
          await saveConversationMeta(currentUid, { ...conversation, updatedAt: now });
          await saveMessageToCloud(currentUid, conversation.id, finalMessage);
          setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          clearWriteSyncError();
        } catch (err) {
          reportSyncWriteError(err);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          setMessagesByConvId((prev) => ({
            ...prev,
            [conversation.id]: (prev[conversation.id] ?? []).filter(
              (m) => m.id !== assistantMessage.id
            ),
          }));
        } else {
          const netErrorMsg: Message = {
            ...assistantMessage,
            error: {
              code: 'NETWORK_ERROR',
              message: 'Connection failed while generating the image. Please try again.',
              retryable: true,
            },
          };
          upsertLocalMessage(conversation.id, netErrorMsg);
          try {
            await saveMessageToCloud(currentUid, conversation.id, netErrorMsg);
          } catch (syncErr) {
            reportSyncWriteError(syncErr);
          }
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
        setStreamingMessageId(null);
      }
    },
    [clearWriteSyncError, reportSyncWriteError, upsertLocalConvMeta, upsertLocalMessage]
  );

  const runAssistantStream = useCallback(
    async (
      currentUid: string,
      conversation: Conversation,
      historyForApi: Array<Pick<Message, 'role' | 'content' | 'attachments'>>
    ) => {
      const assistantMessage: Message = {
        id: createId('msg'),
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        model: conversation.model,
      };

      upsertLocalMessage(conversation.id, assistantMessage);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);
      setStreamingMessageId(assistantMessage.id);

      let accumulated = '';
      let finalMessage: Message = assistantMessage;

      const persistFinal = async (msgToSave: Message) => {
        const now = Date.now();
        upsertLocalMessage(conversation.id, msgToSave);
        upsertLocalConvMeta({ ...conversation, updatedAt: now });
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        try {
          await saveConversationMeta(currentUid, { ...conversation, updatedAt: now });
          await saveMessageToCloud(currentUid, conversation.id, msgToSave);
          setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          clearWriteSyncError();
        } catch (err) {
          reportSyncWriteError(err);
        }
      };

      try {
        await streamChatCompletion({
          model: conversation.model,
          messages: historyForApi,
          signal: controller.signal,
          onEvent(event) {
            if (event.type === 'delta') {
              accumulated += event.text;
              finalMessage = { ...assistantMessage, content: accumulated };
              upsertLocalMessage(conversation.id, finalMessage);
            } else if (event.type === 'error') {
              finalMessage = {
                ...assistantMessage,
                content: accumulated,
                error: {
                  message: event.message,
                  code: event.code,
                  retryable: event.retryable,
                },
              };
              void persistFinal(finalMessage);
            } else if (event.type === 'done') {
              void persistFinal(finalMessage);
            }
          },
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          if (accumulated.trim()) {
            void persistFinal({ ...assistantMessage, content: accumulated });
          } else {
            setMessagesByConvId((prev) => ({
              ...prev,
              [conversation.id]: (prev[conversation.id] ?? []).filter(
                (m) => m.id !== assistantMessage.id
              ),
            }));
          }
        } else {
          finalMessage = {
            ...assistantMessage,
            error: {
              code: 'NETWORK_ERROR',
              message:
                'Connection failed while contacting the IGRIS server. Check your network and retry.',
              retryable: true,
            },
          };
          void persistFinal(finalMessage);
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
        setStreamingMessageId(null);
      }
    },
    [clearWriteSyncError, reportSyncWriteError, upsertLocalConvMeta, upsertLocalMessage]
  );

  const sendMessage = useCallback(
    async (explicitText?: string) => {
      if (!uid) return;
      const text = (explicitText ?? draft).trim();
      const pendingAttachments = explicitText ? [] : attachments;

      if (isStreaming) return;
      if (imageMode && !explicitText && !text) return;
      if (!text && pendingAttachments.length === 0) return;

      if (!isOnline) {
        setOfflineNotice(
          'You are currently offline. IGRIS cannot generate new responses until your connection returns. Your draft has been kept safe.'
        );
        return;
      }

      setOfflineNotice(null);
      const isCreatingImage = !explicitText && imageMode;
      const now = Date.now();

      const userMessage: Message = {
        id: createId('msg'),
        role: 'user',
        content: text,
        createdAt: now,
        ...(pendingAttachments.length > 0 ? { attachments: pendingAttachments } : {}),
        ...(isCreatingImage ? { isImageRequest: true, imageAspectRatio: aspectRatio } : {}),
      };

      const isFirstTurn = !activeConversation;
      let targetConv: Conversation;
      let existingMessages: Message[];

      if (activeConversation) {
        existingMessages = messagesByConvIdRef.current[activeConversation.id] ?? [];
        targetConv = {
          ...activeConversation,
          model: selectedModel,
          updatedAt: now,
          messages: [...existingMessages, userMessage],
        };
      } else {
        existingMessages = [];
        targetConv = {
          id: createId('conv'),
          title: deriveQuickTitle(text || 'Image analysis'),
          model: selectedModel,
          messages: [userMessage],
          createdAt: now,
          updatedAt: now,
        };
        setActiveConversationId(targetConv.id);
        pendingConvCreatesRef.current.add(targetConv.id);
        void setUserLastActiveConversationId(uid, targetConv.id).catch(() => {});
      }

      // Optimistic local state update
      upsertLocalConvMeta(targetConv);
      upsertLocalMessage(targetConv.id, userMessage);

      // Persist conversation metadata and user message to Cloud Firestore
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      try {
        await saveConversationMeta(uid, targetConv);
        await saveMessageToCloud(uid, targetConv.id, userMessage);
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');
        clearWriteSyncError();
      } catch (err) {
        reportSyncWriteError(err);
      } finally {
        if (isFirstTurn) {
          pendingConvCreatesRef.current.delete(targetConv.id);
          setConvReadyTick((t) => t + 1);
        }
      }

      setDraft('');
      setAttachments([]);
      if (isCreatingImage) {
        setImageMode(false);
      }
      void storageRepo.clearDraft(draftKey);
      void storageRepo.clearDraft(`${uid}:${targetConv.id}`);

      // Automatic concise title generation on first turn
      if (isFirstTurn && text) {
        const convId = targetConv.id;
        void generateConversationTitle(text).then(async (generated) => {
          if (!generated) return;
          const existing = conversationsRef.current.find((c) => c.id === convId);
          if (!existing || existing.isCustomTitle) return;
          const updatedMeta: Conversation = { ...existing, title: generated };
          upsertLocalConvMeta(updatedMeta);
          try {
            await saveConversationMeta(uid, updatedMeta);
          } catch {
            // Non-fatal title sync failure
          }
        });
      }

      if (isCreatingImage) {
        await runImageGeneration(uid, targetConv, text, aspectRatio);
        return;
      }

      const historyForApi = [...existingMessages, userMessage]
        .filter(
          (m) =>
            !m.error &&
            !m.generatedImage &&
            !m.isImageRequest &&
            (m.content.trim().length > 0 || (m.attachments?.length ?? 0) > 0)
        )
        .map(({ role, content, attachments: att }) => ({
          role,
          content,
          ...(att && att.length > 0 ? { attachments: att } : {}),
        }));

      await runAssistantStream(uid, targetConv, historyForApi);
    },
    [
      activeConversation,
      aspectRatio,
      attachments,
      clearWriteSyncError,
      draft,
      draftKey,
      imageMode,
      isOnline,
      isStreaming,
      reportSyncWriteError,
      runAssistantStream,
      runImageGeneration,
      selectedModel,
      uid,
      upsertLocalConvMeta,
      upsertLocalMessage,
    ]
  );

  const regenerateLatest = useCallback(async () => {
    if (!uid || !activeConversation || isStreaming) return;
    if (!isOnline) {
      setOfflineNotice('Cannot regenerate while offline. Reconnect and try again.');
      return;
    }

    const currentMsgs = messagesByConvIdRef.current[activeConversation.id] ?? [];
    const lastUserIdx = [...currentMsgs]
      .map((m, idx) => ({ m, idx }))
      .reverse()
      .find((entry) => entry.m.role === 'user')?.idx;

    if (lastUserIdx === undefined) return;

    const lastUserMsg = currentMsgs[lastUserIdx];
    const keptMessages = currentMsgs.slice(0, lastUserIdx + 1);
    const keepIds = new Set(keptMessages.map((m) => m.id));

    setMessagesByConvId((prev) => ({
      ...prev,
      [activeConversation.id]: keptMessages,
    }));

    try {
      await pruneMessagesInCloud(uid, activeConversation.id, keepIds);
    } catch (err) {
      reportSyncWriteError(err);
    }

    const updatedConv: Conversation = {
      ...activeConversation,
      model: selectedModel,
      messages: keptMessages,
      updatedAt: Date.now(),
    };

    if (lastUserMsg.isImageRequest) {
      await runImageGeneration(
        uid,
        updatedConv,
        lastUserMsg.content,
        lastUserMsg.imageAspectRatio || aspectRatio
      );
      return;
    }

    const historyForApi = keptMessages
      .filter(
        (m) =>
          !m.error &&
          !m.generatedImage &&
          !m.isImageRequest &&
          (m.content.trim().length > 0 || (m.attachments?.length ?? 0) > 0)
      )
      .map(({ role, content, attachments: att }) => ({
        role,
        content,
        ...(att && att.length > 0 ? { attachments: att } : {}),
      }));

    await runAssistantStream(uid, updatedConv, historyForApi);
  }, [
    activeConversation,
    aspectRatio,
    isOnline,
    isStreaming,
    reportSyncWriteError,
    runAssistantStream,
    runImageGeneration,
    selectedModel,
    uid,
  ]);

  const editLatestUserMessage = useCallback(
    async (newContent: string) => {
      if (!uid || !activeConversation || isStreaming) return;
      if (!isOnline) {
        setOfflineNotice('Cannot re-send edited message while offline. Reconnect and try again.');
        return;
      }

      const currentMsgs = messagesByConvIdRef.current[activeConversation.id] ?? [];
      const lastUserIdx = [...currentMsgs]
        .map((m, idx) => ({ m, idx }))
        .reverse()
        .find((entry) => entry.m.role === 'user')?.idx;

      if (lastUserIdx === undefined) return;

      const updatedUserMsg: Message = {
        ...currentMsgs[lastUserIdx],
        content: newContent,
        createdAt: Date.now(),
      };
      const keptMessages = [...currentMsgs.slice(0, lastUserIdx), updatedUserMsg];
      const keepIds = new Set(keptMessages.map((m) => m.id));

      setMessagesByConvId((prev) => ({
        ...prev,
        [activeConversation.id]: keptMessages,
      }));

      try {
        await pruneMessagesInCloud(uid, activeConversation.id, keepIds);
        await saveMessageToCloud(uid, activeConversation.id, updatedUserMsg);
      } catch (err) {
        reportSyncWriteError(err);
      }

      const updatedConv: Conversation = {
        ...activeConversation,
        model: selectedModel,
        messages: keptMessages,
        updatedAt: Date.now(),
      };

      const historyForApi = keptMessages
        .filter(
          (m) =>
            !m.error &&
            !m.generatedImage &&
            !m.isImageRequest &&
            (m.content.trim().length > 0 || (m.attachments?.length ?? 0) > 0)
        )
        .map(({ role, content, attachments: att }) => ({
          role,
          content,
          ...(att && att.length > 0 ? { attachments: att } : {}),
        }));

      await runAssistantStream(uid, updatedConv, historyForApi);
    },
    [
      activeConversation,
      isOnline,
      isStreaming,
      reportSyncWriteError,
      runAssistantStream,
      selectedModel,
      uid,
    ]
  );

  const renameConversation = useCallback(
    (id: string, title: string) => {
      if (!uid) return;
      const trimmed = title.trim();
      if (!trimmed) return;
      const target = conversationsRef.current.find((c) => c.id === id);
      if (!target) return;
      const updated: Conversation = {
        ...target,
        title: trimmed,
        isCustomTitle: true,
        updatedAt: Date.now(),
      };
      upsertLocalConvMeta(updated);
      void renameConversationInCloud(uid, id, trimmed).catch(reportSyncWriteError);
    },
    [reportSyncWriteError, uid, upsertLocalConvMeta]
  );

  const deleteConversation = useCallback(
    (id: string) => {
      if (!uid) return;
      if (id === activeConversationId) {
        stopGeneration();
        setActiveConversationId(null);
        setDraft('');
        setAttachments([]);
        void setUserLastActiveConversationId(uid, null).catch(() => {});
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setMessagesByConvId((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      void storageRepo.clearDraft(`${uid}:${id}`);
      void deleteConversationFromCloud(uid, id).catch(reportSyncWriteError);
    },
    [activeConversationId, reportSyncWriteError, stopGeneration, uid]
  );

  const clearAllHistory = useCallback(() => {
    if (!uid) return;
    stopGeneration();
    setConversations([]);
    setMessagesByConvId({});
    setActiveConversationId(null);
    setDraft('');
    setAttachments([]);
    setSearchQuery('');
    void clearAllConversationsFromCloud(uid).catch(reportSyncWriteError);
  }, [reportSyncWriteError, stopGeneration, uid]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void storageRepo.saveSettings(next);
      return next;
    });
    if (patch.defaultModel) {
      setSelectedModel(patch.defaultModel);
    }
  }, []);

  const handleSelectModel = useCallback(
    (modelId: PublicModelId) => {
      setSelectedModel(modelId);
      if (uid && activeConversation) {
        const updated: Conversation = { ...activeConversation, model: modelId };
        upsertLocalConvMeta(updated);
        void saveConversationMeta(uid, updated).catch(reportSyncWriteError);
      }
    },
    [activeConversation, reportSyncWriteError, uid, upsertLocalConvMeta]
  );

  const exportHistoryJson = useCallback(() => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'IGRIS — The Shadow Commander',
        conversations: hydratedConversations,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `igris-chat-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [hydratedConversations]);

  return {
    hydrated: settingsHydrated,
    loadingChats,
    loadingMessages,
    syncStatus,
    syncError,
    dismissSyncError: () => {
      syncErrorSourceRef.current = null;
      setSyncError(null);
    },
    conversations: hydratedConversations,
    groupedConversations,
    activeConversation,
    activeConversationId,
    settings,
    models,
    isConfigured,
    imageGenerationAvailable,
    selectedModel,
    draft,
    attachments,
    imageMode,
    aspectRatio,
    searchQuery,
    isStreaming,
    streamingMessageId,
    offlineNotice,
    setSearchQuery,
    setImageMode,
    setAspectRatio,
    addAttachments,
    removeAttachment,
    handleDraftChange,
    handleSelectModel,
    startNewChat,
    selectConversation,
    sendMessage,
    stopGeneration,
    regenerateLatest,
    editLatestUserMessage,
    renameConversation,
    deleteConversation,
    clearAllHistory,
    updateSettings,
    exportHistoryJson,
  };
}

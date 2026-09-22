import { useCallback, useEffect, useRef, useState } from 'react';
import { getDeletedMessageUpdate } from '~/common/chat/moderation';
import {
  appendChatEvent,
  appendChatMessage,
  applyModerationEvent,
  createChatFeed,
  filterModeratedMessages,
  getFirstLiveMessageId,
  mergeChatHistory,
  setMessageDeletion,
  setMessageModeration,
  setUserModeration,
} from '~/common/chat/chatFeed';
import { findKeywordRuleMatch, applyKeywordRuleAction } from '~/modules/keyword-moderation/keywordModeration';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { getChannel, getSubscriberBadges } from '~/lib/Kick/getChannel';
import { getChatHistory } from '~/lib/Kick/getChat';
import { parseLiveChatMessage } from '~/common/chat/messages';
import { isChatCleared, isMessageDeleted, parseChatEvent } from '~/common/chat/events';
import { getClipReplaySource, getVodReplaySource } from '~/lib/Kick/getVideo';
import { getActiveModerationHides } from '~/common/chat/moderationHides';
import { connectChatEvents } from '~/lib/Kick/realtime';
import { getCurrentUser } from '~/lib/Kick/getUser';

import { getChatPerformanceSettings } from '~/store/chatPerformance';
import { subscribeToEmoteUpdates } from '~/store/emotes';
import type { SubscriberBadge } from '~/types/channel';
import type { ChatConnectionStatus, ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatFeedItem, RealtimeEvent } from '~/types/events';
import type { KeywordRuleMatch } from '~/types/moderation';
import type { KickRoute, ReplaySource } from '~/types/playback';
import type { ModerationController } from '~/composables/useModeration';
import { useModeration } from '~/composables/useModeration';
import { useReplayChat } from '~/composables/useReplayChat';
import { useChatSettings } from '~/composables/chat/useChatSettings';
import type { ChatSettings } from '~/composables/chat/useChatSettings';
import { log } from '~/lib/logger';
import { getChatFeature } from '~/store/chatFeatures';

interface ChatSessionState {
  loading: boolean;
  error: string | null;
  items: ChatFeedItem[];
  chatroomId: number | null;
  historyChannelId: number | null;
  broadcasterId: number | null;
  channelId: number | null;
  subscriptionEnabled: boolean;
  subscriberBadges: SubscriberBadge[];
  channelSlug: string;
  replaySource: ReplaySource | null;
  firstLiveMessageId: string | null;
  connectionStatus: ChatConnectionStatus;
}

interface ChatSession {
  state: ChatSessionState;
  moderation: ModerationController;
  settings: ChatSettings;
  loadPreviousReplayMessages: () => Promise<void>;
}

type ChatItemUpdate = (items: ChatFeedItem[]) => ChatFeedItem[];

interface PendingKeywordAction {
  message: ChatMessage;
  match: KeywordRuleMatch;
}

const initialState: ChatSessionState = {
  loading: true,
  error: null,
  items: [],
  chatroomId: null,
  historyChannelId: null,
  broadcasterId: null,
  channelId: null,
  subscriptionEnabled: false,
  subscriberBadges: [],
  channelSlug: '',
  replaySource: null,
  firstLiveMessageId: null,
  connectionStatus: 'idle',
};

export function useChatSession(route: KickRoute): ChatSession {
  const [state, setState] = useState<ChatSessionState>(initialState);
  const settings = useChatSettings();
  const markModerated = useCallback((message: ChatMessage, moderationState: ChatModerationState | null): void => {
    setState((current) => ({
      ...current,
      items:
        moderationState === 'deleted'
          ? setMessageModeration(current.items, message.id, moderationState)
          : setUserModeration(current.items, message.sender.id, moderationState),
    }));
  }, []);
  const moderation = useModeration(
    state.channelSlug || route.channelSlug,
    state.chatroomId,
    state.broadcasterId,
    markModerated,
  );
  const moderationRef = useRef(moderation);
  const settingsRef = useRef(settings);
  const channelSlugRef = useRef(state.channelSlug || route.channelSlug);
  const pendingKeywordActions = useRef<Map<string, PendingKeywordAction>>(new Map());
  const firstLiveMessageId = useRef<string | null>(null);

  useEffect(() => {
    moderationRef.current = moderation;
    settingsRef.current = settings;
    channelSlugRef.current = state.channelSlug || route.channelSlug;
  }, [moderation, route.channelSlug, settings, state.channelSlug]);

  useEffect(() => {
    if (!moderation.access.canModerate || !pendingKeywordActions.current.size) return;

    pendingKeywordActions.current.forEach(({ message, match }, messageId) => {
      applyKeywordRuleAction(moderation, message, match, channelSlugRef.current);
      pendingKeywordActions.current.delete(messageId);
    });
  }, [moderation]);

  const handleReplayMessages = useCallback((messages: ChatMessage[]): void => {
    setState((current) => ({ ...current, loading: false, error: null, items: createChatFeed(messages) }));
  }, []);
  const handleReplayError = useCallback((message: string): void => {
    setState((current) => ({ ...current, loading: false, error: message }));
  }, []);
  const replay = useReplayChat({
    source: state.replaySource,
    channelId: state.historyChannelId,
    historyLimit: settings.performance.historyLimit,
    onMessages: handleReplayMessages,
    onError: handleReplayError,
  });

  useEffect(() => {
    const controller = new AbortController();
    const routePendingKeywordActions = pendingKeywordActions.current;
    let disconnectEvents: (() => void) | null = null;
    let updateTimer: number | null = null;
    let pendingUpdates: ChatItemUpdate[] = [];
    let historyRecoveryPending = false;

    const flushUpdates = (): void => {
      updateTimer = null;
      const updates = pendingUpdates;
      pendingUpdates = [];
      if (!updates.length) return;

      setState((current) => ({
        ...current,
        items: updates.reduce((items, update) => update(items), current.items),
      }));
    };

    const queueUpdate = (update: ChatItemUpdate): void => {
      const delay = getChatPerformanceSettings().messageDelay;
      if (delay <= 0) {
        setState((current) => ({ ...current, items: update(current.items) }));
        return;
      }

      pendingUpdates.push(update);
      updateTimer ??= window.setTimeout(flushUpdates, delay);
    };

    const unsubscribeEmoteUpdates = subscribeToEmoteUpdates((update) => {
      if (route.kind === 'vod' || route.kind === 'clip') return;
      if (update.channelSlug.toLocaleLowerCase() !== channelSlugRef.current.toLocaleLowerCase()) return;
      queueUpdate((items) => appendChatEvent(items, { kind: 'seventv-emote', ...update }));
    });

    const handleEvent = (event: RealtimeEvent): void => {
      const message = parseLiveChatMessage(event.name, event.data);
      if (message) {
        const nextFirstLiveMessageId = getFirstLiveMessageId(firstLiveMessageId.current, message.id);
        if (nextFirstLiveMessageId !== firstLiveMessageId.current) {
          firstLiveMessageId.current = nextFirstLiveMessageId;
          setState((current) => ({ ...current, firstLiveMessageId: message.id }));
        }

        const currentSettings = settingsRef.current;
        const match = findKeywordRuleMatch(currentSettings.keywordRules, message.content, channelSlugRef.current);
        const matchedMessage: ChatMessage = match
          ? { ...message, keywordMatch: { ruleId: match.ruleId, label: match.label } }
          : message;
        queueUpdate((items) => appendChatMessage(items, matchedMessage));

        if (match) {
          const result = applyKeywordRuleAction(moderationRef.current, matchedMessage, match, channelSlugRef.current);
          if (result === 'not-ready') {
            routePendingKeywordActions.set(matchedMessage.id, { message: matchedMessage, match });
          }
        }
        return;
      }

      const deletedMessage = isMessageDeleted(event.name) ? getDeletedMessageUpdate(event.data) : null;
      if (deletedMessage) {
        void hideModeratedMessage(channelSlugRef.current, deletedMessage.messageId);
        queueUpdate((items) => setMessageDeletion(items, deletedMessage.messageId, deletedMessage.autoModeration));
        return;
      }

      if (isChatCleared(event.name)) {
        if (getChatFeature('ignoreClearChat')) {
          queueUpdate((items) =>
            appendChatEvent(items, {
              kind: 'clear-prevented',
              id: `clear-prevented-${Date.now()}`,
            }),
          );
          return;
        }
        pendingUpdates = [];
        if (updateTimer !== null) window.clearTimeout(updateTimer);
        updateTimer = null;
        setState((current) => ({ ...current, items: [] }));
        return;
      }

      const chatEvent = parseChatEvent(event.name, event.data);
      if (!chatEvent) return;
      if (chatEvent.kind === 'ban' || chatEvent.kind === 'timeout') {
        void hideModeratedUser(channelSlugRef.current, chatEvent.username);
      } else if (chatEvent.kind === 'unban' || chatEvent.kind === 'untimeout') {
        void clearModeratedUser(channelSlugRef.current, chatEvent.username);
      }
      queueUpdate((items) => appendChatEvent(applyModerationEvent(items, chatEvent), chatEvent));
    };

    async function loadChat(): Promise<void> {
      try {
        firstLiveMessageId.current = null;
        setState(initialState);
        const clipSource =
          route.kind === 'clip' ? await getClipReplaySource(route.clipId, route.channelSlug, controller.signal) : null;
        const dashboardUser = route.kind === 'dashboard' ? await getCurrentUser(controller.signal) : null;
        const channelSlug = clipSource?.channelSlug ?? dashboardUser?.slug ?? route.channelSlug;
        if (!channelSlug) throw new Error('Could not resolve the Kick channel for this replay.');

        const channelPromise = getChannel(channelSlug, controller.signal);
        const [channel, replaySource, subscriberBadges] = await Promise.all([
          channelPromise,
          channelPromise.then((channel) =>
            route.kind === 'vod'
              ? getVodReplaySource(route.videoId, channel.id, channel.slug, controller.signal)
              : clipSource,
          ),
          getSubscriberBadges(channelSlug, controller.signal),
        ]);
        if (controller.signal.aborted) return;

        let messages: ChatMessage[] = [];
        let initialMessageIds: string[] = [];
        let historyError: string | null = null;
        if (!replaySource) {
          try {
            const [history, moderationHides] = await Promise.all([
              getChatHistory(channel.chatroom.channel_id, controller.signal),
              getActiveModerationHides(channel.slug, controller.signal),
            ]);
            initialMessageIds = history.map((message) => message.id);
            messages = filterModeratedMessages(history, moderationHides);
            log.info(`Chat history loaded (${messages.length} messages) (site/kick)`);
          } catch (error) {
            if (controller.signal.aborted) return;
            log.warn('Chat history unavailable (site/kick)', error);
            historyError = error instanceof Error ? error.message : 'Could not load chat history.';
          }
        }
        if (controller.signal.aborted) return;

        setState({
          loading: Boolean(replaySource),
          error: historyError,
          items: mergeChatHistory(messages, []),
          chatroomId: channel.chatroom.id,
          historyChannelId: channel.chatroom.channel_id,
          broadcasterId: channel.user_id,
          channelId: channel.id,
          subscriptionEnabled: channel.subscription_enabled === true,
          subscriberBadges,
          channelSlug: replaySource?.channelSlug ?? channel.slug,
          replaySource,
          firstLiveMessageId: null,
          connectionStatus: replaySource ? 'idle' : 'connecting',
        });

        if (!replaySource) {
          const recoverChatHistory = (): void => {
            if (historyRecoveryPending || controller.signal.aborted) return;
            historyRecoveryPending = true;
            void Promise.all([
              getChatHistory(channel.chatroom.channel_id, controller.signal),
              getActiveModerationHides(channel.slug, controller.signal),
            ])
              .then(([history, moderationHides]): void => {
                if (controller.signal.aborted) return;
                const recoveredMessages = filterModeratedMessages(history, moderationHides);
                queueUpdate((items) => mergeChatHistory(recoveredMessages, items));
                setState((current) => ({ ...current, error: null }));
                log.debug(`Chat history recovered (${recoveredMessages.length} messages) (site/kick)`);
              })
              .catch((error: unknown): void => {
                if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return;
                log.warn('Chat history recovery unavailable (site/kick)', error);
              })
              .finally((): void => {
                historyRecoveryPending = false;
              });
          };

          disconnectEvents = connectChatEvents({
            chatroomId: channel.chatroom.id,
            channelId: channel.id,
            initialMessageIds,
            onEvent: handleEvent,
            onRecovery: recoverChatHistory,
            onConnectionChange: (connectionStatus) => {
              if (connectionStatus === 'connected') log.debug(`Chat session connected (${channel.slug}) (site/kick)`);
              setState((current) => ({
                ...current,
                connectionStatus,
                error: connectionStatus === 'connected' && current.chatroomId ? null : current.error,
              }));
            },
          });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        log.error('Chat session failed to load (site/kick)', error);
        setState({
          ...initialState,
          loading: false,
          error: error instanceof Error ? error.message : 'Could not load chat.',
          channelSlug: route.channelSlug,
        });
      }
    }

    void loadChat();
    return (): void => {
      controller.abort();
      if (updateTimer !== null) window.clearTimeout(updateTimer);
      pendingUpdates = [];
      routePendingKeywordActions.clear();
      unsubscribeEmoteUpdates();
      disconnectEvents?.();
    };
  }, [route]);

  return { state, moderation, settings, loadPreviousReplayMessages: replay.loadPrevious };
}

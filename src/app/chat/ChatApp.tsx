import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  appendChatEvent,
  appendChatMessage,
  applyModerationEvent,
  filterModeratedMessages,
  mergeChatHistory,
  setMessageModeration,
  setUserModeration,
} from '~/common/chatFeed';
import { useChatScroll } from '~/composables/useChatScroll';
import { useChatPerformance } from '~/composables/useChatPerformance';
import { useReplayChat } from '~/composables/useReplayChat';
import { useModeration } from '~/composables/useModeration';
import { useKeywordRules } from '~/composables/useKeywordRules';
import { useLoadedEmotes } from '~/composables/useEmotes';
import { getChannel, getSubscriberBadges } from '~/lib/channel';
import type { SubscriberBadge } from '~/types/badges';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import { getChatHistory, parseLiveChatMessage } from '~/lib/chat';
import { getDeletedMessageId, isChatCleared, parseChatEvent } from '~/lib/events';
import { connectChatEvents } from '~/lib/pusher';
import { getClipReplaySource, getVodReplaySource } from '~/lib/playback';
import type { ChatFeedItem, PusherEvent } from '~/types/events';
import type { UserCardMessage, UserCardRequest } from '~/types/userCard';
import type { KickRoute, ReplaySource } from '~/types/playback';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { ReplyBar } from '~/app/chat/reply/ReplyBar';
import { UserCard } from '~/app/chat/user-card/UserCard';
import { ModLogger } from '~/modules/mod-logger/ModLogger';
import { getChatPerformanceSettings } from '~/store/chatPerformance';
import { getModerationHides, hideModeratedMessage, hideModeratedUser } from '~/db/database';
import { findKeywordRuleMatch } from '~/common/moderation';
import { applyKeywordRuleAction } from '~/modules/keyword-moderation/keywordModeration';
import type { KeywordRuleMatch } from '~/types/moderation';

interface ChatAppProps {
  route: KickRoute;
}

interface ChatState {
  loading: boolean;
  error: string | null;
  items: ChatFeedItem[];
  chatroomId: number | null;
  historyChannelId: number | null;
  broadcasterId: number | null;
  channelId: number | null;
  subscriberBadges: SubscriberBadge[];
  channelSlug: string;
  replaySource: ReplaySource | null;
}

type ChatItemUpdate = (items: ChatFeedItem[]) => ChatFeedItem[];
interface PendingKeywordAction {
  message: ChatMessage;
  match: KeywordRuleMatch;
}

const initialState: ChatState = {
  loading: true,
  error: null,
  items: [],
  chatroomId: null,
  historyChannelId: null,
  broadcasterId: null,
  channelId: null,
  subscriberBadges: [],
  channelSlug: '',
  replaySource: null,
};

export function ChatApp({ route }: ChatAppProps): React.JSX.Element {
  const [state, setState] = useState<ChatState>(initialState);
  const [userCard, setUserCard] = useState<UserCardRequest | null>(null);
  const performanceSettings = useChatPerformance();
  const emotes = useLoadedEmotes();
  const markModerated = useCallback((message: ChatMessage, moderationState: ChatModerationState): void => {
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
  const keywordRules = useKeywordRules();
  const moderationRef = useRef(moderation);
  const keywordRulesRef = useRef(keywordRules);
  const channelSlugRef = useRef(state.channelSlug || route.channelSlug);
  const pendingKeywordActions = useRef<Map<string, PendingKeywordAction>>(new Map());
  useEffect(() => {
    moderationRef.current = moderation;
    keywordRulesRef.current = keywordRules;
    channelSlugRef.current = state.channelSlug || route.channelSlug;
  }, [keywordRules, moderation, route.channelSlug, state.channelSlug]);
  useEffect(() => {
    if (!moderation.access.canModerate || !pendingKeywordActions.current.size) return;

    pendingKeywordActions.current.forEach(({ message, match }, messageId) => {
      applyKeywordRuleAction(moderation, message, match, channelSlugRef.current);
      pendingKeywordActions.current.delete(messageId);
    });
  }, [moderation]);
  const handleReplayMessages = useCallback((messages: ChatMessage[]): void => {
    setState((current) => ({ ...current, loading: false, error: null, items: mergeChatHistory(messages, []) }));
  }, []);
  const handleReplayError = useCallback((message: string): void => {
    setState((current) => ({ ...current, loading: false, error: message }));
  }, []);
  const replayChat = useReplayChat({
    source: state.replaySource,
    channelId: state.historyChannelId,
    onMessages: handleReplayMessages,
    onError: handleReplayError,
  });
  const retainedItems = useMemo(
    () => state.items.slice(-performanceSettings.historyLimit),
    [performanceSettings.historyLimit, state.items],
  );
  const {
    items: visibleItems,
    onScroll,
    paused,
    pendingCount,
    resume,
    scroller,
  } = useChatScroll(
    retainedItems,
    state.replaySource ? replayChat.loadPrevious : undefined,
    performanceSettings.catchUpDuration,
  );
  const userMessages = useMemo<UserCardMessage[]>(() => {
    if (!userCard) return [];
    return state.items.flatMap((item) =>
      item.kind === 'message' && item.message.sender.id === userCard.sender.id
        ? [
            {
              id: item.message.id,
              content: item.message.content,
              createdAt: item.message.createdAt,
              moderationState: item.message.moderationState,
            },
          ]
        : [],
    );
  }, [state.items, userCard]);

  useEffect(() => {
    const controller = new AbortController();
    const routePendingKeywordActions = pendingKeywordActions.current;
    let disconnectEvents: (() => void) | null = null;
    let updateTimer: number | null = null;
    let pendingUpdates: ChatItemUpdate[] = [];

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

    const handleEvent = (event: PusherEvent): void => {
      const message = parseLiveChatMessage(event.name, event.data);
      if (message) {
        const match = findKeywordRuleMatch(keywordRulesRef.current, message.content, channelSlugRef.current);
        const matchedMessage: ChatMessage = match
          ? { ...message, keywordMatch: { ruleId: match.ruleId, label: match.label } }
          : message;
        queueUpdate((items) => appendChatMessage(items, matchedMessage));

        if (match) {
          const result = applyKeywordRuleAction(moderationRef.current, matchedMessage, match, channelSlugRef.current);
          if (result === 'not-ready')
            routePendingKeywordActions.set(matchedMessage.id, { message: matchedMessage, match });
        }
        return;
      }

      const deletedMessageId = getDeletedMessageId(event.name, event.data);
      if (deletedMessageId) {
        void hideModeratedMessage(channelSlugRef.current, deletedMessageId);
        queueUpdate((items) => setMessageModeration(items, deletedMessageId, 'deleted'));
        return;
      }

      if (isChatCleared(event.name)) {
        pendingUpdates = [];
        if (updateTimer !== null) window.clearTimeout(updateTimer);
        updateTimer = null;
        setState((current) => ({ ...current, items: [] }));
        return;
      }

      const chatEvent = parseChatEvent(event.name, event.data);
      if (chatEvent) {
        if (chatEvent.kind === 'ban') {
          void hideModeratedUser(channelSlugRef.current, chatEvent.username);
        } else if (chatEvent.kind === 'timeout') {
          void hideModeratedUser(channelSlugRef.current, chatEvent.username);
        }
        queueUpdate((items) => appendChatEvent(applyModerationEvent(items, chatEvent), chatEvent));
      }
    };

    async function loadChat(): Promise<void> {
      try {
        setState(initialState);
        const clipSource =
          route.kind === 'clip' ? await getClipReplaySource(route.clipId, route.channelSlug, controller.signal) : null;
        const channelSlug = clipSource?.channelSlug ?? route.channelSlug;
        if (!channelSlug) throw new Error('Could not resolve the Kick channel for this replay.');

        const channelPromise = getChannel(channelSlug, controller.signal);
        const subscriberBadgesPromise = getSubscriberBadges(channelSlug, controller.signal);
        const channel = await channelPromise;
        const replaySourcePromise =
          route.kind === 'vod'
            ? getVodReplaySource(route.videoId, channel.id, channel.slug, controller.signal)
            : Promise.resolve(clipSource);
        const [replaySource, subscriberBadges] = await Promise.all([replaySourcePromise, subscriberBadgesPromise]);
        if (controller.signal.aborted) return;

        let messages: ChatMessage[] = [];
        let historyError: string | null = null;
        if (!replaySource) {
          try {
            const [history, moderationHides] = await Promise.all([
              getChatHistory(channel.chatroom.channel_id, controller.signal),
              getModerationHides(channel.slug),
            ]);
            messages = filterModeratedMessages(history, moderationHides);
          } catch (error) {
            if (controller.signal.aborted) return;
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
          subscriberBadges,
          channelSlug: replaySource?.channelSlug ?? channel.slug,
          replaySource,
        });

        if (!replaySource) {
          disconnectEvents = connectChatEvents({
            chatroomId: channel.chatroom.id,
            channelId: channel.id,
            onEvent: handleEvent,
          });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : 'Could not load chat.';
        setState({
          loading: false,
          error: message,
          items: [],
          chatroomId: null,
          historyChannelId: null,
          broadcasterId: null,
          channelId: null,
          subscriberBadges: [],
          channelSlug: route.channelSlug,
          replaySource: null,
        });
      }
    }

    void loadChat();
    return (): void => {
      controller.abort();
      if (updateTimer !== null) window.clearTimeout(updateTimer);
      pendingUpdates = [];
      routePendingKeywordActions.clear();
      disconnectEvents?.();
    };
  }, [route]);

  return (
    <SubscriberBadgeProvider badges={state.subscriberBadges}>
      <div className="scrollable-container zenx-chat-scroller">
        <div ref={scroller} className="scrollable-contents" onScroll={onScroll}>
          <div id="zenx-message-container" className="zenx-message-container">
            {state.loading && <div className="zenx-chat-status">Loading chat…</div>}
            {state.error && <div className="zenx-chat-status zenx-chat-status-error">{state.error}</div>}
            {!state.loading && state.chatroomId && (
              <ChatList
                items={visibleItems}
                moderation={moderation}
                emotes={emotes}
                replayStartedAt={state.replaySource?.startedAt}
                onUserClick={setUserCard}
              />
            )}
          </div>
        </div>
        <ChatScrollButton pendingCount={pendingCount} visible={paused} onResume={resume} />
      </div>
      <ReplyBar />
      <ModLogger items={state.items} canModerate={moderation.access.canModerate} />
      {userCard && (
        <UserCard
          key={userCard.sender.id}
          request={userCard}
          channelSlug={state.channelSlug || route.channelSlug}
          channelId={state.channelId}
          broadcasterId={state.broadcasterId}
          moderation={moderation}
          emotes={emotes}
          sessionMessages={userMessages}
          onClose={() => setUserCard(null)}
        />
      )}
    </SubscriberBadgeProvider>
  );
}

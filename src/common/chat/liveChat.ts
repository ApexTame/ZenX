import {
  appendChatEvent,
  appendChatMessage,
  applyModerationEvent,
  filterModeratedMessages,
  mergeChatHistory,
  setMessageDeletion,
} from '~/common/chat/chatFeed';
import type { ChatChannel } from '~/common/chat/chatChannel';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { getDeletedMessageUpdate } from '~/common/chat/moderation';
import { getActiveModerationHides } from '~/common/chat/moderationHides';
import { parseLiveChatMessage } from '~/common/chat/messages';
import { isChatCleared, isMessageDeleted, parseChatEvent } from '~/common/chat/events';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { getChatHistory } from '~/lib/Kick/getChat';
import { connectChatEvents } from '~/lib/Kick/realtime';
import { log } from '~/lib/logger';
import { getChatFeature } from '~/store/chatFeatures';
import { getChatPerformanceSettings } from '~/store/chatPerformance';
import { subscribeToEmoteUpdates } from '~/store/emotes';
import type { ChatConnectionStatus, ChatMessage } from '~/types/chat';
import type { ChatFeedItem, RealtimeEvent } from '~/types/events';

interface LiveChatOptions {
  channel: ChatChannel;
  timeline: ChatTimeline;
  prepareMessage: (message: ChatMessage) => ChatMessage;
  onConnectionChange: (status: ChatConnectionStatus) => void;
  onRecovery: () => void;
}

/** Owns live delivery, batching, recovery and persisted moderation events. */
export function connectLiveChat({
  channel: loaded,
  timeline,
  prepareMessage,
  onConnectionChange,
  onRecovery,
}: LiveChatOptions): () => void {
  const { channel, initialMessageIds } = loaded;
  const controller = new AbortController();
  let timer = 0;
  let frame = 0;
  let recovering = false;
  let recoverAgain = false;
  let updates: Array<(items: ChatFeedItem[]) => ChatFeedItem[]> = [];

  const flush = (): void => {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    timer = 0;
    frame = 0;
    const pending = updates;
    updates = [];
    if (!controller.signal.aborted && pending.length) {
      timeline.update((items) => pending.reduce((current, update) => update(current), items));
    }
  };
  const cancelPending = (): void => {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    timer = 0;
    frame = 0;
    updates = [];
  };
  const queue = (update: (items: ChatFeedItem[]) => ChatFeedItem[]): void => {
    if (controller.signal.aborted) return;
    updates.push(update);
    if (updates.length >= 1_000) {
      flush();
      return;
    }
    if (timer || frame) return;
    const delay = getChatPerformanceSettings().messageDelay;
    if (delay > 0) timer = window.setTimeout(flush, delay);
    else {
      frame = window.requestAnimationFrame(flush);
      timer = window.setTimeout(flush, 32);
    }
  };
  const handleEvent = (event: RealtimeEvent): void => {
    if (controller.signal.aborted) return;
    const message = parseLiveChatMessage(event.name, event.data);
    if (message) {
      timeline.markLive(message.id);
      const prepared = prepareMessage(message);
      queue((items) => appendChatMessage(items, prepared));
      return;
    }
    const deletion = isMessageDeleted(event.name) ? getDeletedMessageUpdate(event.data) : null;
    if (deletion) {
      void hideModeratedMessage(channel.slug, deletion.messageId);
      queue((items) => setMessageDeletion(items, deletion.messageId, deletion.autoModeration));
      return;
    }
    if (isChatCleared(event.name)) {
      if (getChatFeature('ignoreClearChat'))
        queue((items) => appendChatEvent(items, { kind: 'clear-prevented', id: `clear-prevented-${Date.now()}` }));
      else {
        cancelPending();
        timeline.update(() => []);
      }
      return;
    }
    const chatEvent = parseChatEvent(event.name, event.data);
    if (!chatEvent) return;
    if (chatEvent.kind === 'ban' || chatEvent.kind === 'timeout')
      void hideModeratedUser(channel.slug, chatEvent.username);
    if (chatEvent.kind === 'unban' || chatEvent.kind === 'untimeout')
      void clearModeratedUser(channel.slug, chatEvent.username);
    queue((items) => appendChatEvent(applyModerationEvent(items, chatEvent), chatEvent));
  };
  const recover = (): void => {
    if (controller.signal.aborted) return;
    if (recovering) {
      recoverAgain = true;
      return;
    }
    recovering = true;
    void Promise.all([
      getChatHistory(channel.chatroom.channel_id, controller.signal),
      getActiveModerationHides(channel.slug, controller.signal),
    ])
      .then(([history, hides]) => {
        if (controller.signal.aborted) return;
        queue((items) => mergeChatHistory(filterModeratedMessages(history, hides), items));
        onRecovery();
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) log.warn('Chat history recovery unavailable (site/kick)', error);
      })
      .finally(() => {
        recovering = false;
        if (recoverAgain) {
          recoverAgain = false;
          recover();
        }
      });
  };
  const stopEmotes = subscribeToEmoteUpdates((update) => {
    if (update.channelSlug.toLocaleLowerCase() === channel.slug.toLocaleLowerCase())
      queue((items) => appendChatEvent(items, { kind: 'seventv-emote', ...update }));
  });
  const stopEvents = connectChatEvents({
    chatroomId: channel.chatroom.id,
    channelId: channel.id,
    initialMessageIds,
    onEvent: handleEvent,
    onRecovery: recover,
    onConnectionChange: (status) => {
      if (!controller.signal.aborted) onConnectionChange(status);
    },
  });
  return (): void => {
    controller.abort();
    cancelPending();
    stopEvents();
    stopEmotes();
  };
}

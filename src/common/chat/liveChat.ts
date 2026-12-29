import {
  appendChatEvent,
  appendChatMessages,
  applyHistoryDeletions,
  applyModerationEvent,
  filterModeratedMessages,
  mergeChatHistory,
  replaceChatMessage,
  setMessageDeletion,
  setUserModeration,
} from '~/common/chat/chatFeed';
import type { ChatChannel } from '~/common/chat/chatChannel';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { getDeletedMessageUpdate, mergeAutoModeration } from '~/common/chat/moderation';
import { getActiveModerationHides } from '~/common/chat/moderationHides';
import { getWireEventName } from '~/common/chat/messages';
import { hasChatEventId, parseChatEvent } from '~/common/chat/events';
import { unwrapRecord } from '~/common/objects';
import { clearModeratedUser, getModerationHides, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import type { ModerationHideRecord } from '~/db/moderation';
import { getChatHistory } from '~/lib/Kick/getChat';
import { connectChatEvents, isChatMessageDeleted, rememberChatMessageDeletion } from '~/lib/Kick/realtime';
import { log } from '~/lib/logger';
import { readNumberSetting, readToggleSetting } from '~/db/moduleSettings';
import { subscribeToEmoteUpdates } from '~/store/emotes/emoteStore';
import type { ChatAutoModeration, ChatConnectionStatus, ChatMessage } from '~/types/chat';
import type { ChatFeedItem, RealtimeEvent } from '~/types/events';

interface LiveChatOptions {
  channel: ChatChannel;
  timeline: ChatTimeline;
  prepareMessage: (message: ChatMessage) => ChatMessage;
  onConnectionChange: (status: ChatConnectionStatus) => void;
  onRecovery: () => void;
}

interface QueuedUpdate {
  apply: (items: ChatFeedItem[]) => ChatFeedItem[];
  replacement?: ChatMessage;
}

const maximumTrackedIds = 2_000;
const duplicateModerationWindowMs = 2_000;

function trimToLimit<Key>(collection: {
  size: number;
  keys(): IterableIterator<Key>;
  delete(key: Key): boolean;
}): void {
  while (collection.size > maximumTrackedIds) {
    const oldest = collection.keys().next();
    if (oldest.done) break;
    collection.delete(oldest.value);
  }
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
  let recoveryTimer = 0;
  let recoveryAttempts = 0;
  let recoveryGeneration = 0;
  let pendingSnapshot: ChatMessage[] = [];
  let pendingRecovery: ChatMessage[] = [];
  const queuedHistory: ChatMessage[][] = [];
  let historyLookup: { source: ChatFeedItem[]; merged: ChatFeedItem[] } | undefined;
  let clearedAt = 0;
  let lastClear: { fingerprint: string; receivedAt: number; id: string } | null = null;
  const clearedMessageIds = new Set<string>();
  const deletedMessages = new Map<string, ChatAutoModeration | null>();
  const recentModerationEvents = new Map<string, number>();
  const lastModerationKind = new Map<string, string>();
  let lastFlushAt = 0;
  let pendingCount = 0;
  let updates: Array<ChatMessage[] | QueuedUpdate> = [];

  // Coalesce rapid bursts to ~15 commits/sec when delay is 0 while keeping idle messages instant on the next frame.
  const burstCooldownMs = 64;

  const cancelPending = (): void => {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    timer = 0;
    frame = 0;
    updates = [];
    queuedHistory.length = 0;
    historyLookup = undefined;
    pendingCount = 0;
  };
  const flush = (): void => {
    const pending = updates;
    cancelPending();
    if (controller.signal.aborted || !pending.length) return;
    lastFlushAt = performance.now();
    if (pending.length === 1 && Array.isArray(pending[0])) {
      timeline.appendMessages(pending[0]);
      return;
    }
    timeline.update((items) =>
      pending.reduce(
        (current, update) => (Array.isArray(update) ? appendChatMessages(current, update) : update.apply(current)),
        items,
      ),
    );
  };
  const scheduleFlush = (): void => {
    if (++pendingCount >= 1_000) {
      flush();
      return;
    }
    if (timer || frame) return;
    const delay = readNumberSetting('new-message-delay', 0, 0, 1_000);
    if (delay > 0) {
      timer = window.setTimeout(flush, delay);
      return;
    }
    const remaining = burstCooldownMs - (performance.now() - lastFlushAt);
    if (remaining > 8) {
      timer = window.setTimeout(flush, Math.ceil(remaining));
    } else {
      frame = window.requestAnimationFrame(flush);
      timer = window.setTimeout(flush, 32);
    }
  };
  const queue = (apply: QueuedUpdate['apply'], replacement?: ChatMessage): void => {
    if (controller.signal.aborted) return;
    updates.push({ apply, replacement });
    scheduleFlush();
  };
  // The moderation log needs the pending text without publishing the delayed batch.
  const findMessage = (matches: (message: ChatMessage) => boolean): ChatMessage | null => {
    for (let index = updates.length - 1; index >= 0; index--) {
      const update = updates[index];
      if (Array.isArray(update)) {
        const message = update.findLast(matches);
        if (message) return message;
      } else if (update.replacement && matches(update.replacement)) return update.replacement;
    }
    const source = timeline.getItems();
    // Share the feed's ordering and duplicate rules, but keep the context of rows awaiting eviction.
    if (queuedHistory.length && historyLookup?.source !== source) {
      const merged = queuedHistory.reduce((items, messages) => mergeChatHistory(messages, items, Infinity), source);
      historyLookup = { source, merged };
    }
    const item = (historyLookup?.merged ?? source).findLast((item) => item.kind === 'message' && matches(item.message));
    return item?.kind === 'message' ? item.message : null;
  };
  const applyCachedDeletion = (message: ChatMessage, replacesMessageId?: string): ChatMessage => {
    if (!deletedMessages.size) return message;
    const deletion = deletedMessages.get(message.id);
    const replaced =
      replacesMessageId &&
      deletedMessages.has(replacesMessageId) &&
      findMessage((entry) => entry.id === replacesMessageId && entry.sender.id === message.sender.id)
        ? deletedMessages.get(replacesMessageId)
        : undefined;
    if (deletion === undefined && replaced === undefined) return message;
    const autoModeration = mergeAutoModeration(
      message.autoModeration,
      mergeAutoModeration(deletion ?? undefined, replaced ?? undefined),
    );
    return { ...message, moderationState: 'deleted', ...(autoModeration ? { autoModeration } : {}) };
  };
  const handleMessage = (message: ChatMessage, replacesMessageId?: string): void => {
    if (
      clearedMessageIds.has(message.id) ||
      (replacesMessageId && clearedMessageIds.has(replacesMessageId)) ||
      Date.parse(message.createdAt) < clearedAt
    )
      return;
    timeline.markLive(message.id, replacesMessageId);
    const current = applyCachedDeletion(message, replacesMessageId);
    const prepared = current.moderationState === 'deleted' ? current : prepareMessage(current);
    if (replacesMessageId) {
      queue((items) => replaceChatMessage(items, replacesMessageId, prepared), prepared);
      return;
    }
    const previous = updates.at(-1);
    if (Array.isArray(previous)) previous.push(prepared);
    else updates.push([prepared]);
    scheduleFlush();
  };
  const handleDeletion = (data: unknown, receivedAt: number): void => {
    const deletion = getDeletedMessageUpdate(data);
    if (!deletion) return;
    const previous = deletedMessages.get(deletion.messageId);
    const autoModeration = mergeAutoModeration(previous ?? undefined, deletion.autoModeration);
    if (previous !== undefined && autoModeration === (previous ?? undefined)) return;
    deletedMessages.set(deletion.messageId, autoModeration ?? null);
    trimToLimit(deletedMessages);

    timeline.recordModeration({
      kind: 'deleted',
      id: `deleted-${deletion.messageId}`,
      receivedAt,
      messageId: deletion.messageId,
      message: findMessage((message) => message.id === deletion.messageId),
      ...(autoModeration ? { autoModeration } : {}),
    });
    if (previous === undefined) hideModeratedMessage(channel.slug, deletion.messageId);
    queue((items) => setMessageDeletion(items, deletion.messageId, autoModeration));
  };
  const handleClear = (data: unknown, receivedAt: number): void => {
    const payload = unwrapRecord(data);
    const sourceId = payload?.id;
    const fingerprint = JSON.stringify(payload ?? data) ?? '';
    // ID-less clears can arrive through several channel aliases together.
    const id =
      typeof sourceId === 'string' || typeof sourceId === 'number'
        ? `clear-${sourceId}`
        : lastClear?.fingerprint === fingerprint && receivedAt - lastClear.receivedAt < 1_000
          ? lastClear.id
          : `clear-${receivedAt}`;
    if (lastClear?.id === id) return;
    lastClear = { fingerprint, receivedAt, id };
    const prevented = readToggleSetting('ignore-clear-chat');
    timeline.recordModeration({ kind: 'clear', id, receivedAt, prevented });
    if (prevented) {
      queue((items) => appendChatEvent(items, { kind: 'clear-prevented', id: `${id}-prevented` }));
      return;
    }
    recoveryGeneration += 1;
    // Kick timestamps have second precision; keep new messages in the current second.
    clearedAt = Math.floor(Date.now() / 1_000) * 1_000;
    // A snapshot or recovery can already have IDs while its saved hides are still loading.
    for (const history of [pendingSnapshot, pendingRecovery, ...queuedHistory]) {
      for (const message of history) clearedMessageIds.add(message.id);
    }
    for (const item of timeline.getItems()) {
      if (item.kind === 'message') clearedMessageIds.add(item.id);
    }
    for (const update of updates) {
      if (Array.isArray(update)) update.forEach((message) => clearedMessageIds.add(message.id));
      else if (update.replacement) clearedMessageIds.add(update.replacement.id);
    }
    trimToLimit(clearedMessageIds);
    cancelPending();
    timeline.update(() => []);
  };
  const handleChatEvent = (event: RealtimeEvent, receivedAt: number): void => {
    const chatEvent = parseChatEvent(event.name, event.data);
    if (!chatEvent) return;
    // The same viewer can redeem a reward repeatedly with an identical payload.
    if (chatEvent.kind === 'reward') {
      chatEvent.id = `reward-${chatEvent.redemptionId || crypto.randomUUID()}`;
    }
    if (chatEvent.kind === 'kicks') {
      const id = chatEvent.messageId ?? chatEvent.id;
      if (deletedMessages.has(id) || isChatMessageDeleted(channel.chatroom.id, id))
        chatEvent.moderationState = 'deleted';
    }
    if (
      chatEvent.kind === 'ban' ||
      chatEvent.kind === 'timeout' ||
      chatEvent.kind === 'unban' ||
      chatEvent.kind === 'untimeout'
    ) {
      // A reversal ends the previous ID-less action's alias window, even if it happens immediately.
      const hasId = hasChatEventId(event.data);
      const username = chatEvent.username.toLocaleLowerCase();
      const seenAt = recentModerationEvents.get(chatEvent.id);
      const repeated = lastModerationKind.get(username) === chatEvent.kind;
      if (seenAt !== undefined && (hasId || (repeated && receivedAt - seenAt < duplicateModerationWindowMs))) return;
      recentModerationEvents.set(chatEvent.id, receivedAt);
      lastModerationKind.set(username, chatEvent.kind);
      trimToLimit(recentModerationEvents);
      trimToLimit(lastModerationKind);
      // An ID-less fingerprint groups alias deliveries, but each accepted action needs its own feed and log row.
      if (!hasId) chatEvent.id = `${chatEvent.kind}-${crypto.randomUUID()}`;
    }
    if (chatEvent.kind === 'ban' || chatEvent.kind === 'timeout') {
      const username = chatEvent.username.toLocaleLowerCase();
      const message = findMessage((entry) => entry.sender.username.toLocaleLowerCase() === username);
      timeline.recordModeration({ ...chatEvent, receivedAt, message });
      hideModeratedUser(channel.slug, chatEvent.username);
    } else if (chatEvent.kind === 'unban' || chatEvent.kind === 'untimeout') {
      timeline.recordModeration({ ...chatEvent, receivedAt });
      clearModeratedUser(channel.slug, chatEvent.username);
    }
    queue((items) => appendChatEvent(applyModerationEvent(items, chatEvent), chatEvent));
  };
  const handleEvent = (event: RealtimeEvent): void => {
    if (controller.signal.aborted) return;
    const receivedAt = Date.now();
    if (event.message) {
      handleMessage(event.message, event.replacesMessageId);
      return;
    }
    const name = getWireEventName(event.name);
    if (name === 'MessageDeletedEvent') {
      handleDeletion(event.data, receivedAt);
      return;
    }
    if (name === 'ChatroomClearEvent') {
      handleClear(event.data, receivedAt);
      return;
    }
    handleChatEvent(event, receivedAt);
  };
  const queueHistory = (history: ChatMessage[], hides: ModerationHideRecord[]): void => {
    const current = clearedAt
      ? history.filter((message) => !clearedMessageIds.has(message.id) && Date.parse(message.createdAt) >= clearedAt)
      : history;
    const visible = filterModeratedMessages(current, hides);
    const messages = deletedMessages.size ? visible.map((message) => applyCachedDeletion(message)) : visible;
    queuedHistory.push(messages);
    historyLookup = undefined;
    queue((items) => mergeChatHistory(messages, items));
  };
  const recordHistoryDeletions = (messages: ChatMessage[]): void => {
    timeline.recordHistoryDeletions(messages);
    // A live row can flush before the saved hides lookup lets the full history merge.
    if (updates.length && messages.some((message) => message.moderationState === 'deleted')) {
      queue((items) => applyHistoryDeletions(messages, items));
    }
  };
  const handleSnapshot = (messages: ChatMessage[]): void => {
    if (controller.signal.aborted || !messages.length) return;
    const generation = recoveryGeneration;
    pendingSnapshot = messages;
    recordHistoryDeletions(messages);
    // Native snapshots are history. Reuse stored hides without rerunning keyword actions or user lookups.
    getModerationHides(channel.slug).then((hides) => {
      pendingSnapshot = [];
      if (!controller.signal.aborted && generation === recoveryGeneration) queueHistory(messages, hides);
    });
  };
  const recover = (): void => {
    if (controller.signal.aborted) return;
    window.clearTimeout(recoveryTimer);
    recoveryTimer = 0;
    if (!navigator.onLine) return;
    if (recovering) {
      recoverAgain = true;
      return;
    }
    recovering = true;
    const generation = recoveryGeneration;
    const deadline = new AbortController();
    const signal = AbortSignal.any([controller.signal, deadline.signal]);
    const timeout = window.setTimeout(() => deadline.abort(), 10_000);
    const history = getChatHistory(channel.chatroom.channel_id, signal).then((messages) => {
      if (!signal.aborted && generation === recoveryGeneration) {
        pendingRecovery = messages;
        recordHistoryDeletions(messages);
      }
      return messages;
    });
    Promise.all([history, getActiveModerationHides(channel.slug, signal)])
      .then(([history, hides]) => {
        if (controller.signal.aborted || generation !== recoveryGeneration) return;
        queueHistory(history, hides);
        recoveryAttempts = 0;
        onRecovery();
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && generation === recoveryGeneration) {
          log.warn('Chat history recovery unavailable (site/kick)', error);
          recoveryTimer = window.setTimeout(recover, Math.min(30_000, 2_000 * 2 ** Math.min(recoveryAttempts++, 4)));
        }
      })
      .finally(() => {
        pendingRecovery = [];
        window.clearTimeout(timeout);
        recovering = false;
        if (recoverAgain) {
          recoverAgain = false;
          recover();
        }
      });
  };
  const stopLocal = timeline.subscribeMessageModeration((message, state, source) => {
    if (state === 'deleted') rememberChatMessageDeletion(channel.chatroom.id, message.id);
    // Replay newer confirmations after already queued events so a delayed reversal cannot undo a fresh ban.
    if (source === 'history' || !updates.length) return;
    queue((items) =>
      state === 'deleted' ? setMessageDeletion(items, message.id) : setUserModeration(items, message.sender, state),
    );
  });
  const stopEmotes = subscribeToEmoteUpdates((update) => {
    if (update.channelSlug.toLocaleLowerCase() === channel.slug.toLocaleLowerCase())
      queue((items) => appendChatEvent(items, { kind: 'seventv-emote', ...update }));
  });
  const stopEvents = connectChatEvents({
    chatroomId: channel.chatroom.id,
    channelId: channel.id,
    initialMessageIds,
    onEvent: handleEvent,
    onSnapshot: handleSnapshot,
    onRecovery: recover,
    onConnectionChange: (status) => {
      if (!controller.signal.aborted) onConnectionChange(status);
    },
  });
  return (): void => {
    controller.abort();
    window.clearTimeout(recoveryTimer);
    cancelPending();
    stopEvents();
    stopEmotes();
    stopLocal();
  };
}

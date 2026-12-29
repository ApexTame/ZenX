import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { watchChatInputs } from '~/common/chat/chatHost';
import type { NativeChatInput } from '~/common/chat/chatHost';
import { parseChatEvent } from '~/common/chat/events';
import { getWireEventName } from '~/common/chat/messages';
import { readToggleSetting } from '~/db/moduleSettings';
import { getChannel, normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { getChatHistory } from '~/lib/Kick/getChat';
import { getCurrentUser } from '~/lib/Kick/getUser';
import { sendChatMessage } from '~/lib/Kick/chatSender';
import { connectChatEvents, isChatMessageDeleted } from '~/lib/Kick/realtime';
import { subscribeKickAuthorization } from '~/lib/Kick/request';
import { log } from '~/lib/logger';
import { encodeAutoMessageEmotes } from '~/modules/chat/auto-messages/autoMessageEmotes';
import {
  autoMessageFingerprint,
  claimAutoMessageAttempt,
  isAutoMessageCoolingDown,
} from '~/modules/chat/auto-messages/autoMessageAttempts';
import { readAutoMessageRules, subscribeAutoMessageRules } from '~/modules/chat/auto-messages/autoMessageStore';
import {
  formatAutoMessage,
  matchesAutoMessageRule,
  parseAutoMessageEvent,
} from '~/modules/chat/auto-messages/autoMessageMatching';
import type { AutoMessageEvent } from '~/modules/chat/auto-messages/autoMessageMatching';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';
import type { RealtimeEvent } from '~/types/events';

interface AutoMessagesStatus {
  channel: string;
  message: string;
  error: boolean;
}

const statusState = { snapshot: { channel: '', message: 'Auto Messages is off.', error: false } };
const statusListeners = new Set<() => void>();

function publishStatus(message: string, channel = '', error = false): void {
  const current = statusState.snapshot;
  if (current.message === message && current.channel === channel && current.error === error) return;
  statusState.snapshot = { channel, message, error };
  statusListeners.forEach((listener) => listener());
}

export function readAutoMessagesStatus(): AutoMessagesStatus {
  return statusState.snapshot;
}

export function subscribeAutoMessagesStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return (): void => {
    statusListeners.delete(listener);
  };
}

function currentRoute() {
  return getKickRoute(location.pathname, location.search, location.hostname);
}

function startChat(chat: NativeChatInput, rules: AutoMessageRule[]): () => void {
  const controller = new AbortController();
  const signal = controller.signal;
  const routeKey = getKickRouteKey(currentRoute());
  const timers = new Set<number>();
  const active = (): boolean =>
    !signal.aborted && chat.input.isConnected && getKickRouteKey(currentRoute()) === routeKey;
  const usable = (): boolean =>
    active() && chat.input.contentEditable !== 'false' && chat.input.getAttribute('aria-disabled') !== 'true';

  const run = async (): Promise<void> => {
    publishStatus('Loading chat...', chat.channelSlug);
    const setupSignal = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
    const [channel, user] = await Promise.all([getChannel(chat.channelSlug, setupSignal), getCurrentUser(setupSignal)]);
    if (!active()) return;
    if (!user) {
      publishStatus('Sign in to Kick to send automatic messages.', chat.channelSlug, true);
      return;
    }
    let roomSpacing = 0;
    if (channel.chatroom.slow_mode) {
      const interval = channel.chatroom.message_interval;
      if (typeof interval !== 'number' || !Number.isSafeInteger(interval) || interval <= 0) {
        publishStatus('Auto Messages paused because the slow mode interval is unavailable.', channel.slug, true);
        return;
      }
      roomSpacing = interval * 1_000;
    }
    publishStatus('Waiting for the active Auto Messages tab...', channel.slug);
    await navigator.locks.request(
      `zenx-auto-messages:${user.id}:${channel.chatroom.id}`,
      { signal },
      async (): Promise<void> => {
        if (!active()) return;
        const startedAt = Date.now();
        // History is only an exclusion list. Never reply to it or replay it after reconnecting.
        const history = await getChatHistory(
          channel.chatroom.channel_id,
          AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        );
        if (!active()) return;
        const seen = new Set(history.slice(-2_000).map(({ id }) => autoMessageFingerprint(`message:${id}`)));
        let connected = false;
        let pending: { event: AutoMessageEvent; cancelled: boolean } | undefined;
        const deleted = (event: AutoMessageEvent): boolean =>
          event.messageId !== undefined && isChatMessageDeleted(channel.chatroom.id, event.messageId);
        const send = async (rule: AutoMessageRule, event: AutoMessageEvent): Promise<void> => {
          if (!usable() || !connected || pending || !navigator.onLine || deleted(event)) return;
          const cooldown = rule.trigger === 'interval' ? rule.intervalMinutes * 60_000 : rule.cooldownSeconds * 1_000;
          if (isAutoMessageCoolingDown(user.id, channel.chatroom.id, rule.id, cooldown, roomSpacing)) return;
          const attempt = { event, cancelled: false };
          pending = attempt;
          try {
            await navigator.locks.request('zenx-auto-messages-send', { ifAvailable: true }, async (lock) => {
              if (!lock || !usable() || !connected || attempt.cancelled) return;
              const currentUser = await getCurrentUser(AbortSignal.any([signal, AbortSignal.timeout(15_000)]));
              if (!active()) return;
              if (!currentUser) {
                publishStatus('Could not verify your Kick account. This message was skipped.', channel.slug, true);
                return;
              }
              if (currentUser.id !== user.id) {
                publishStatus('Your Kick account changed. Auto Messages has paused.', channel.slug, true);
                controller.abort();
                return;
              }
              if (!usable() || !connected || attempt.cancelled || deleted(event)) return;
              const content = encodeAutoMessageEmotes(
                formatAutoMessage(rule.message, { ...event, channel: channel.slug }),
                rule.emotes,
              );
              if (!content || content.length > 500 || content.startsWith('/')) {
                publishStatus('This message is too long or empty after filling in its details.', channel.slug, true);
                return;
              }
              await sendChatMessage(
                channel.chatroom.id,
                content,
                signal,
                () =>
                  usable() &&
                  connected &&
                  !attempt.cancelled &&
                  !deleted(event) &&
                  claimAutoMessageAttempt(user.id, channel.chatroom.id, rule.id, event.id, cooldown, roomSpacing),
              );
              if (usable()) publishStatus(`Sent ${rule.name || 'an automatic message'}.`, channel.slug);
            });
          } catch (error: unknown) {
            if (!signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) {
              publishStatus('Could not send the message. It will not be retried.', channel.slug, true);
              log.warn(`Auto Messages could not send in ${channel.slug}.`, error);
            }
          } finally {
            pending = undefined;
          }
        };
        const onEvent = (wire: RealtimeEvent): void => {
          if (!active()) return;
          // Only chat messages and KICKs gifts have a source subject to chat moderation.
          if (!wire.message && pending?.event.messageId) {
            const name = getWireEventName(wire.name);
            if (name === 'MessageDeletedEvent') {
              if (deleted(pending.event)) pending.cancelled = true;
              return;
            }
            if (name === 'ChatroomClearEvent') {
              if (!readToggleSetting('ignore-clear-chat')) pending.cancelled = true;
              return;
            }
            if (name === 'UserBannedEvent') {
              const action = parseChatEvent(wire.name, wire.data);
              if (
                (action?.kind === 'ban' || action?.kind === 'timeout') &&
                action.username.toLocaleLowerCase() === pending.event.username.toLocaleLowerCase()
              )
                pending.cancelled = true;
              return;
            }
          }
          const event = parseAutoMessageEvent(wire);
          if (!event || event.userId === user.id || event.username.toLowerCase() === user.username.toLowerCase())
            return;
          if (event.kind === 'message' && event.createdAt === null) return;
          if (event.createdAt !== null && (!Number.isFinite(event.createdAt) || event.createdAt < startedAt)) return;
          const key = autoMessageFingerprint(`${event.kind}:${event.id}`);
          if (seen.has(key)) return;
          seen.add(key);
          if (seen.size > 2_000) seen.delete(seen.values().next().value!);
          const rule = rules.find((rule) => rule.trigger !== 'interval' && matchesAutoMessageRule(rule, event));
          if (rule) send(rule, event);
        };
        const schedule = (rule: AutoMessageRule, delay = rule.intervalMinutes * 60_000): void => {
          const timer = window.setTimeout(() => {
            timers.delete(timer);
            if (signal.aborted) return;
            const event: AutoMessageEvent = {
              id: `interval:${Date.now()}`,
              kind: 'message',
              userId: null,
              username: '',
              message: '',
              count: 0,
              createdAt: null,
            };
            send(rule, event).finally(() => {
              if (!signal.aborted && chat.input.isConnected) schedule(rule);
            });
          }, delay);
          timers.add(timer);
        };
        const stopEvents = connectChatEvents({
          chatroomId: channel.chatroom.id,
          channelId: channel.id,
          initialMessageIds: history.map(({ id }) => id),
          onEvent,
          onConnectionChange: (status) => {
            connected = status === 'connected' || status === 'fallback';
            if (active()) publishStatus(connected ? 'Ready to send.' : 'Connecting to chat...', channel.slug);
          },
          onRecovery: () => undefined,
        });
        const timerSpacing = Math.max(6_000, roomSpacing + 1_000);
        rules
          .filter(({ trigger }) => trigger === 'interval')
          .forEach((rule, index) => schedule(rule, rule.intervalMinutes * 60_000 + index * timerSpacing));
        try {
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener('abort', () => resolve(), { once: true });
          });
        } finally {
          stopEvents();
          timers.forEach((timer) => window.clearTimeout(timer));
          timers.clear();
        }
      },
    );
  };
  run().catch((error: unknown) => {
    if (!signal.aborted) {
      publishStatus('Could not connect Auto Messages. Reopen this channel to try again.', chat.channelSlug, true);
      log.warn(`Auto Messages is unavailable in ${chat.channelSlug}.`, error);
    }
  });
  return (): void => controller.abort();
}

export function startAutoMessages(): () => void {
  if (window.self !== window.top) return (): void => undefined;
  if (!navigator.locks) {
    publishStatus('This browser does not support Auto Messages across tabs.', '', true);
    return (): void => publishStatus('Auto Messages is off.');
  }
  const state = { stopInputs: (): void => undefined, stopped: false };
  const refresh = (): void => {
    state.stopInputs();
    if (state.stopped) return;
    publishStatus('Open a channel with an enabled message.');
    const rules = readAutoMessageRules().filter(({ enabled }) => enabled);
    if (!rules.length) return;
    state.stopInputs = watchChatInputs(
      (chat) => {
        if (!['channel', 'popout', 'event'].includes(currentRoute().kind)) return (): void => undefined;
        const channel = normalizeChannelSlug(chat.channelSlug);
        const selected = rules.filter((rule) => rule.channel === channel);
        return selected.length ? startChat(chat, selected) : (): void => undefined;
      },
      document,
      getKickRouteKey,
    );
  };
  const stopRules = subscribeAutoMessageRules(refresh);
  const stopIdentity = subscribeKickAuthorization(refresh);
  refresh();
  return (): void => {
    state.stopped = true;
    stopRules();
    stopIdentity();
    state.stopInputs();
    publishStatus('Auto Messages is off.');
  };
}

import { useCallback, useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { appendChatEvent } from '~/common/chat/chatFeed';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { useModuleSetting } from '~/composables/useModuleSetting';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import { createNukeEngine } from './engine';
import type { NukeEngine } from './engine';
import { parseNukeCommand } from './parse';
import {
  getNukeDefaults,
  NUKE_ACTION,
  NUKE_FUTURE,
  NUKE_LOOKBACK,
  NUKE_PROTECT,
  NUKE_REASON,
  NUKE_TIMEOUT,
} from './settings';
import { EmptyNukeSnapshot } from './types';
import type { NukeActionDetail, NukePreviewCounts, NukeRequest, NukeSnapshot } from './types';

function sameRequest(a: NukeRequest, b: NukeRequest): boolean {
  return (
    a.pattern === b.pattern &&
    a.action === b.action &&
    (a.action !== 'timeout' || a.timeoutMinutes === b.timeoutMinutes) &&
    a.pastSeconds === b.pastSeconds &&
    a.futureSeconds === b.futureSeconds &&
    a.protectRoles === b.protectRoles &&
    (a.action === 'delete' || a.reason === b.reason)
  );
}

function createPreview(engine: NukeEngine, request: NukeRequest, canModerate: (message: ChatMessage) => boolean) {
  // The four sample names cannot identify a replacement target with the same count.
  const target = (message: ChatMessage) => (request.action === 'delete' ? message.id : message.sender.id);
  let scanning = new Set<string | number>();
  const preview = engine.preview(request, (message) => {
    if (!canModerate(message)) return false;
    scanning.add(target(message));
    return true;
  });
  if (!preview) return null;

  let targets = scanning;
  scanning = new Set();
  let displayed: NukePreviewCounts | null = null;
  let displayedAt = 0;
  return {
    ...preview,
    subscribe: (notify: () => void) =>
      preview.subscribe(() => {
        targets = scanning;
        scanning = new Set();
        notify();
      }),
    onDisplay(counts: NukePreviewCounts | null) {
      displayed = counts;
      displayedAt = performance.timeOrigin + performance.now();
    },
    matches(current: NukeRequest, event: KeyboardEvent): boolean {
      // A queued key can predate a newer commit, including in a pop-out with its own clock.
      const pressedAt = (event.view?.performance.timeOrigin ?? performance.timeOrigin) + event.timeStamp;
      if (!displayed || pressedAt < displayedAt || displayed !== preview.getSnapshot()) return false;
      if (!sameRequest(request, current)) return false;
      // History notifications are batched. Recheck the initial targets synchronously before run().
      let added = false;
      const fresh = engine.preview(request, (message) => {
        if (!canModerate(message)) return false;
        if (!targets.has(target(message))) added = true;
        return true;
      });
      return (
        !added &&
        fresh?.userCount === displayed.userCount &&
        (request.action !== 'delete' || fresh.messageCount === displayed.messageCount)
      );
    },
  };
}

export function useNukePreview(
  engine: NukeEngine | null,
  args: string,
  canModerate: (message: ChatMessage) => boolean,
  revision: number,
) {
  const active = Boolean(engine && args);
  const action = useModuleSetting(active ? NUKE_ACTION : undefined);
  const timeout = useModuleSetting(active ? NUKE_TIMEOUT : undefined);
  const lookback = useModuleSetting(active ? NUKE_LOOKBACK : undefined);
  const future = useModuleSetting(active ? NUKE_FUTURE : undefined);
  const reason = useModuleSetting(active ? NUKE_REASON : undefined);
  const protect = useModuleSetting(active ? NUKE_PROTECT : undefined);

  return useMemo(() => {
    if (!engine || !args) return null;
    const defaults = getNukeDefaults({ action, timeout, lookback, future, reason, protect });
    const parsed = parseNukeCommand(args, defaults);
    if (parsed.kind !== 'run') return null;
    const preview = createPreview(engine, parsed.request, canModerate);
    return preview && { ...preview, review: revision > 0 };
  }, [action, args, canModerate, engine, future, lookback, protect, reason, revision, timeout]);
}

function updateChatModeration(
  timeline: ChatTimeline,
  message: ChatMessage,
  state: ChatModerationState | null,
  detail: NukeActionDetail,
  id: string,
  dispatchedAt: number,
  moderator: string,
): void {
  timeline.applyLocalModeration(message, state);

  const receivedAt = Date.now();
  if (state === 'deleted') {
    timeline.recordModeration({ id, receivedAt, kind: 'deleted', messageId: message.id, message });
    return;
  }

  const author = { id, receivedAt, username: message.sender.username, moderator, nukeDispatchedAt: dispatchedAt };
  if (state === 'banned') {
    timeline.recordModeration({ ...author, kind: 'ban', message });
  } else if (state === 'timedout') {
    timeline.recordModeration({ ...author, kind: 'timeout', duration: detail.timeoutMinutes * 60, message });
  } else {
    timeline.recordModeration({ ...author, kind: detail.action === 'timeout' ? 'untimeout' : 'unban' });
  }
}

export function useNuke(enabled: boolean): { engine: NukeEngine | null; snapshot: NukeSnapshot } {
  const { moderation, settings, state, timeline } = useChatContext();
  const { userId, signal } = moderation.access;
  const operatorId =
    moderation.access.canModerate && (!settings.currentUser || settings.currentUser.id === userId) ? userId : null;
  const [binding, setBinding] = useState<{ engine: NukeEngine; operatorId: number; signal: AbortSignal } | null>(null);
  const engine =
    enabled && binding && binding.operatorId === operatorId && binding.signal === signal && !signal.aborted
      ? binding.engine
      : null;
  const hasAccess = useEffectEvent(
    (id: number, access: AbortSignal) => enabled && operatorId === id && signal === access && !access.aborted,
  );
  const canModerate = useEffectEvent((message: ChatMessage) => moderation.canModerate(message));
  const getModerator = useEffectEvent(() => settings.currentUser?.username ?? '');

  useEffect(() => {
    if (!enabled || !state.chatroomId || state.replaySource || !operatorId || !signal || signal.aborted) return;

    const instance = createNukeEngine({
      channel: state.channelSlug,
      chatroomId: state.chatroomId,
      operatorId,
      timeline,
      canRun: () => hasAccess(operatorId, signal),
      canModerate,
      moderator: getModerator,
      notice: (text) => {
        timeline.update((items) => appendChatEvent(items, { kind: 'system', id: crypto.randomUUID(), text }));
      },
      onAction: (message, next, detail, id, dispatchedAt) =>
        updateChatModeration(timeline, message, next, detail, id, dispatchedAt, getModerator()),
    });

    let stopped = false;
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      instance.dispose();
      setBinding((current) => (current?.engine === instance ? null : current));
    };
    signal.addEventListener('abort', stop, { once: true });
    queueMicrotask(() => {
      if (!stopped) setBinding({ engine: instance, operatorId, signal });
    });

    return (): void => {
      signal.removeEventListener('abort', stop);
      stop();
    };
  }, [enabled, operatorId, signal, state.channelSlug, state.chatroomId, state.replaySource, timeline]);

  const subscribe = useCallback(
    (listener: () => void): (() => void) => (engine ? engine.subscribe(listener) : (): void => undefined),
    [engine],
  );
  const getSnapshot = useCallback((): NukeSnapshot => (engine ? engine.getSnapshot() : EmptyNukeSnapshot), [engine]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return { engine, snapshot };
}

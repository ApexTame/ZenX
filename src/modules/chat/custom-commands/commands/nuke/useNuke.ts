import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { appendChatEvent, setMessageModeration, setUserModeration } from '~/common/chat/chatFeed';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import { createNukeEngine } from './engine';
import type { NukeEngine } from './engine';
import { EmptyNukeSnapshot } from './types';
import type { NukeRequest, NukeSnapshot } from './types';

function updateChatModeration(
  timeline: ChatTimeline,
  message: ChatMessage,
  state: ChatModerationState | null,
  request: NukeRequest,
  id: string,
  dispatchedAt: number,
  moderator: string,
): void {
  timeline.update((items) => {
    if (state === 'deleted') return setMessageModeration(items, message.id, state);
    return setUserModeration(items, message.sender, state);
  });

  const receivedAt = Date.now();
  if (state === 'deleted') {
    timeline.recordModeration({ id, receivedAt, kind: 'deleted', messageId: message.id, message });
    return;
  }

  const author = { id, receivedAt, username: message.sender.username, moderator, nukeDispatchedAt: dispatchedAt };
  if (state === 'banned') {
    timeline.recordModeration({ ...author, kind: 'ban', message });
  } else if (state === 'timedout') {
    timeline.recordModeration({ ...author, kind: 'timeout', duration: request.timeoutMinutes * 60, message });
  } else {
    timeline.recordModeration({ ...author, kind: request.action === 'timeout' ? 'untimeout' : 'unban' });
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
      onAction: (message, next, request, id, dispatchedAt) =>
        updateChatModeration(timeline, message, next, request, id, dispatchedAt, getModerator()),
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

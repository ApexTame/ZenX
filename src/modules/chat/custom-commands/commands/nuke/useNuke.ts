import { useEffect, useEffectEvent, useRef } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { appendChatEvent, setMessageModeration, setUserModeration } from '~/common/chat/chatFeed';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import { createNukeController } from './controller';
import type { NukeRequest } from './parse';

function updateChatModeration(
  timeline: ChatTimeline,
  message: ChatMessage,
  state: ChatModerationState | null,
  request: NukeRequest,
  id: string,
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

  const author = { id, receivedAt, username: message.sender.username, moderator: '' };
  if (state === 'banned') {
    timeline.recordModeration({ ...author, kind: 'ban', message });
  } else if (state === 'timedout') {
    timeline.recordModeration({ ...author, kind: 'timeout', duration: request.minutes * 60, message });
  } else {
    timeline.recordModeration({ ...author, kind: 'unban' });
  }
}

export function useNuke(enabled: boolean) {
  const { moderation, settings, state, timeline } = useChatContext();
  const controller = useRef<ReturnType<typeof createNukeController> | null>(null);
  const canRun = useEffectEvent(() => moderation.access.canModerate);
  const canModerate = useEffectEvent((message: ChatMessage) => moderation.canModerate(message));
  const getModerator = useEffectEvent(() => settings.currentUser?.username ?? '');

  useEffect(() => {
    if (!enabled || !state.chatroomId || state.replaySource) return;

    const instance = createNukeController({
      channel: state.channelSlug,
      chatroomId: state.chatroomId,
      timeline,
      canRun,
      canModerate,
      moderator: getModerator,
      notice: (text) => {
        timeline.update((items) => appendChatEvent(items, { kind: 'system', id: crypto.randomUUID(), text }));
      },
      onAction: (message, next, request, id) => updateChatModeration(timeline, message, next, request, id),
    });
    controller.current = instance;

    return () => {
      controller.current = null;
      instance.dispose();
    };
  }, [enabled, timeline, state.channelSlug, state.chatroomId, state.replaySource]);

  return controller;
}

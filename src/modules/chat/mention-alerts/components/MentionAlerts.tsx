import { useEffect, useRef } from 'react';
import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { messageMentionsUsername, normalizeChatUsername } from '~/common/chat/mentions';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { createMentionTitleFlasher } from '~/modules/chat/mention-alerts/mentionTitleFlasher';
import type { MentionTitleFlasher } from '~/modules/chat/mention-alerts/mentionTitleFlasher';
import { useChatContext, useChatItems, useFirstLiveMessageId } from '~/app/chat/ChatContext';
import type { ChatMessage } from '~/types/chat';

function messageAlertsUser(message: ChatMessage, currentUsername: string): boolean {
  const username = normalizeChatUsername(currentUsername);
  if (!username || normalizeChatUsername(message.sender.username) === username) return false;
  return (
    normalizeChatUsername(message.reply?.username ?? '') === username ||
    messageMentionsUsername(message.content, username)
  );
}

export default function MentionAlerts(): null {
  const { timeline, settings } = useChatContext();
  const items = useChatItems(timeline);
  const currentUsername = settings.currentUser?.username ?? null;
  const firstLiveMessageId = useFirstLiveMessageId(timeline);
  const enabled = useToggleSetting('mention-alerts', true);
  const flasher = useRef<MentionTitleFlasher | null>(null);
  const contextKey = useRef('');
  const liveStartedAt = useRef<number | null>(null);
  const seenMessageIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    flasher.current = createMentionTitleFlasher();
    return (): void => {
      flasher.current?.destroy();
      flasher.current = null;
    };
  }, []);

  useEffect(() => {
    const route = getKickRoute(location.pathname, location.search, location.hostname);
    const username = normalizeChatUsername(currentUsername ?? '');
    const nextContextKey = `${getKickRouteKey(route)}:${username}`;
    const allMessages = items.flatMap((item) => (item.kind === 'message' ? [item.message] : []));

    if (
      contextKey.current !== nextContextKey ||
      !enabled ||
      !username ||
      route.kind === 'vod' ||
      route.kind === 'clip'
    ) {
      contextKey.current = nextContextKey;
      liveStartedAt.current = null;
      seenMessageIds.current = new Set(allMessages.map((message) => message.id));
      flasher.current?.stop();
      return;
    }

    const liveStart = firstLiveMessageId ? allMessages.findIndex((message) => message.id === firstLiveMessageId) : -1;
    if (liveStart >= 0 && liveStartedAt.current === null) {
      const timestamp = Date.parse(allMessages[liveStart]?.createdAt ?? '');
      if (Number.isFinite(timestamp)) liveStartedAt.current = timestamp;
    }
    const firstLiveTimestamp = liveStartedAt.current;
    const messages =
      liveStart >= 0
        ? allMessages.slice(liveStart)
        : firstLiveTimestamp === null
          ? []
          : allMessages.filter((message) => Date.parse(message.createdAt) >= firstLiveTimestamp);
    const newMessages = messages.filter((message) => !seenMessageIds.current.has(message.id));
    seenMessageIds.current = new Set(allMessages.map((message) => message.id));
    const alert = newMessages.findLast((message) => messageAlertsUser(message, username));
    if (alert) flasher.current?.flash(alert.sender.username);
  }, [currentUsername, enabled, firstLiveMessageId, items]);

  return null;
}

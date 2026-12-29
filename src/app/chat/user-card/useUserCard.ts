import { useEffect, useMemo, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { useUserCardHistory } from '~/app/chat/user-card/useUserCardHistory';
import type { UserCardRequest } from '~/types/user';

function getCardPosition(x: number, y: number): { x: number; y: number } {
  const width = Math.min(392, window.innerWidth - 16);
  const height = Math.min(512, window.innerHeight - 16);
  const requestedX = x > window.innerWidth / 2 ? x - width - 12 : x + 12;
  return {
    x: Math.min(Math.max(requestedX, 8), window.innerWidth - width - 8),
    y: Math.min(Math.max(y - 72, 8), window.innerHeight - height - 8),
  };
}

export function useUserCard(request: UserCardRequest, onClose: () => void) {
  const { state, settings, moderation, timeline } = useChatContext();
  const canManage =
    moderation.access.canModerate &&
    request.sender.id !== moderation.access.userId &&
    request.sender.id !== state.broadcasterId;
  const canManageRoles = moderation.access.broadcaster && canManage;
  const history = useUserCardHistory(request.sender.id, state.channelId, moderation.access.canModerate, timeline);
  const [restriction, setRestriction] = useState<{ banned: boolean } | null>(null);
  useEffect(() => {
    const username = request.sender.username.toLocaleLowerCase();
    const stopEvents = timeline.subscribeModeration((action) => {
      if (action.kind === 'clear' || action.kind === 'deleted' || action.username.toLocaleLowerCase() !== username)
        return;
      setRestriction({ banned: action.kind === 'ban' || action.kind === 'timeout' });
    });
    const stopLocal = timeline.subscribeMessageModeration((message, state) => {
      if (state !== 'deleted' && message.sender.id === request.sender.id) setRestriction({ banned: state !== null });
    });
    return () => {
      stopEvents();
      stopLocal();
    };
  }, [timeline, request.sender.id, request.sender.username]);
  const position = useMemo(() => getCardPosition(request.x, request.y), [request.x, request.y]);

  return {
    request,
    history,
    restriction,
    access: moderation.access,
    onClose,
    position,
    channelSlug: state.channelSlug,
    channelId: state.channelId,
    chatroomId: state.chatroomId,
    currentUserId: settings.currentUser?.id ?? moderation.access.userId,
    subscriptionEnabled: state.subscriptionEnabled,
    canManage,
    canManageRoles,
  };
}

import { useMemo } from 'react';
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
  const position = useMemo(() => getCardPosition(request.x, request.y), [request.x, request.y]);

  return {
    request,
    history,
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

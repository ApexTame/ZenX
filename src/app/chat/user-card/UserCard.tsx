import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { ModerationController } from '~/composables/useModeration';
import { useUserCardData } from '~/composables/useUserCardData';
import type { EmoteMap } from '~/types/emotes';
import type { UserCardMessage, UserCardRequest } from '~/types/userCard';
import { Draggable } from '~/app/settings/components/Draggable';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { UserCardHeader } from '~/app/chat/user-card/UserCardHeader';
import { UserCardHistory } from '~/app/chat/user-card/UserCardHistory';
import { UserCardModeration } from '~/app/chat/user-card/UserCardModeration';

interface UserCardProps {
  request: UserCardRequest;
  channelSlug: string;
  channelId: number | null;
  broadcasterId: number | null;
  moderation: ModerationController;
  emotes: EmoteMap;
  sessionMessages: UserCardMessage[];
  onClose: () => void;
}

function getCardPosition(x: number, y: number): { x: number; y: number } {
  const width = Math.min(372, window.innerWidth - 16);
  const height = Math.min(512, window.innerHeight - 16);
  const requestedX = x > window.innerWidth / 2 ? x - width - 12 : x + 12;
  return {
    x: Math.min(Math.max(requestedX, 8), window.innerWidth - width - 8),
    y: Math.min(Math.max(y - 72, 8), window.innerHeight - height - 8),
  };
}

function normalizeImageUrl(value: string | null): string | null {
  return value?.startsWith('//') ? `https:${value}` : value;
}

export function UserCard({
  request,
  channelSlug,
  channelId,
  broadcasterId,
  moderation,
  emotes,
  sessionMessages,
  onClose,
}: UserCardProps): React.ReactPortal {
  const canViewHistory = moderation.access.canModerate;
  const canManage =
    moderation.access.canModerate &&
    request.sender.id !== moderation.access.userId &&
    request.sender.id !== broadcasterId;
  const user = useUserCardData(request, channelSlug, channelId, canViewHistory, sessionMessages);
  const sessionBanned = sessionMessages.some((message) => message.moderationState === 'banned');
  const position = useMemo(() => getCardPosition(request.x, request.y), [request.x, request.y]);

  return createPortal(
    <Draggable
      className="zenx-user-card"
      initialPosition={position}
      onClose={onClose}
      outsideSelector=".zenx-select-box-menu"
    >
      {(startDragging) => (
        <>
          <UserCardHeader
            sender={request.sender}
            profileImageUrl={normalizeImageUrl(user.profile.profileImageUrl)}
            bannerImageUrl={normalizeImageUrl(user.profile.bannerImageUrl)}
            onClose={onClose}
            onDragStart={startDragging}
          />
          <UserCardDetails profile={user.profile} />
          {canManage && (
            <UserCardModeration
              channelSlug={channelSlug}
              sender={request.sender}
              initiallyBanned={user.profile.banned || sessionBanned}
            />
          )}
          <UserCardHistory
            sender={request.sender}
            messages={user.messages}
            emotes={emotes}
            loading={canViewHistory && user.loading}
            loadingMore={user.loadingMore}
            hasMore={user.hasMore}
            onLoadMore={user.loadMore}
          />
        </>
      )}
    </Draggable>,
    document.body,
  );
}

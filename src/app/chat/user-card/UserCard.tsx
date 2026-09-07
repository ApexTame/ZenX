import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { ModerationController } from '~/composables/useModeration';
import { useUserCardData } from '~/composables/useUserCardData';
import type { EmoteMap } from '~/types/emotes';
import type { KickChatSender, MentionClickHandler } from '~/types/chat';
import type { UserCardMessage, UserCardRequest } from '~/types/user';
import { Draggable } from '~/app/settings/components/Draggable';
import { UserCardHeader } from '~/app/chat/user-card/UserCardHeader';
import { UserCardHistory } from '~/app/chat/user-card/UserCardHistory';
import { UserCardModeration } from '~/app/chat/user-card/UserCardModeration';
import { hasActiveUserModeration } from '~/common/chat/userCardModel';

interface UserCardProps {
  request: UserCardRequest;
  channelSlug: string;
  channelId: number | null;
  chatroomId: number | null;
  currentUserId: number | null;
  subscriptionEnabled: boolean;
  broadcasterId: number | null;
  moderation: ModerationController;
  emotes: EmoteMap;
  sessionMessages: UserCardMessage[];
  chatters: Map<string, KickChatSender>;
  onMentionClick: MentionClickHandler;
  onClose: () => void;
}

function getCardPosition(x: number, y: number): { x: number; y: number } {
  const width = Math.min(392, window.innerWidth - 16);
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
  chatroomId,
  currentUserId,
  subscriptionEnabled,
  broadcasterId,
  moderation,
  emotes,
  sessionMessages,
  chatters,
  onMentionClick,
  onClose,
}: UserCardProps): React.ReactPortal {
  const canViewHistory = moderation.access.canModerate;
  const canManage =
    moderation.access.canModerate &&
    request.sender.id !== moderation.access.userId &&
    request.sender.id !== broadcasterId;
  const canManageRoles = moderation.access.broadcaster && canManage;
  const user = useUserCardData(request, channelSlug, channelId, canViewHistory, sessionMessages);
  const sessionRestricted = hasActiveUserModeration(sessionMessages);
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
            key={request.sender.id}
            sender={request.sender}
            profileImageUrl={normalizeImageUrl(user.profile.profileImageUrl)}
            profileLoading={user.profileLoading}
            profileBadges={user.profile.badges ?? []}
            profileBadgesV2={user.profile.badgesV2 ?? []}
            isLive={user.profile.isLive}
            profile={user.profile}
            channelSlug={channelSlug}
            channelId={channelId}
            chatroomId={chatroomId}
            currentUserId={currentUserId}
            subscriptionEnabled={subscriptionEnabled}
            canManageRoles={canManageRoles}
            onClose={onClose}
            onDragStart={startDragging}
          />
          {canManage && (
            <UserCardModeration
              channelSlug={channelSlug}
              sender={request.sender}
              initiallyBanned={user.profile.banned || sessionRestricted}
            />
          )}
          <UserCardHistory
            sender={request.sender}
            messages={user.messages}
            emotes={emotes}
            loading={canViewHistory && user.loading}
            loadingMore={user.loadingMore}
            historyVersion={user.historyVersion}
            hasMore={user.hasMore}
            onLoadMore={user.loadMore}
            chatters={chatters}
            onMentionClick={onMentionClick}
          />
        </>
      )}
    </Draggable>,
    document.body,
  );
}

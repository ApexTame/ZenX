import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useChatContext } from '~/app/chat/ChatContext';
import { UserCardContext } from '~/app/chat/user-card/UserCardContext';
import { UserCardIdentity } from '~/app/chat/user-card/UserCardIdentity';
import { UserCardHistory } from '~/app/chat/user-card/UserCardHistory';
import { Draggable } from '~/UI/Draggable';
import { useUserCardHistory } from '~/composables/useUserCardHistory';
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

export function UserCard({ request, onClose }: { request: UserCardRequest; onClose: () => void }): React.ReactPortal {
  const { state, settings, moderation, timeline } = useChatContext();
  const history = useUserCardHistory(request.sender.id, state.channelId, moderation.access.canModerate, timeline);
  const canManage =
    moderation.access.canModerate &&
    request.sender.id !== moderation.access.userId &&
    request.sender.id !== state.broadcasterId;
  const context = {
    request,
    history,
    onClose,
    channelSlug: state.channelSlug,
    channelId: state.channelId,
    chatroomId: state.chatroomId,
    currentUserId: settings.currentUser?.id ?? moderation.access.userId,
    subscriptionEnabled: state.subscriptionEnabled,
    canManage,
    canManageRoles: moderation.access.broadcaster && canManage,
  };
  const position = useMemo(() => getCardPosition(request.x, request.y), [request.x, request.y]);
  return createPortal(
    <UserCardContext value={context}>
      <Draggable
        className="zenx-user-card"
        initialPosition={position}
        onClose={onClose}
        outsideSelector=".zenx-select-box-menu"
      >
        {(startDragging) => (
          <>
            <UserCardIdentity onDragStart={startDragging} />
            <UserCardHistory />
          </>
        )}
      </Draggable>
    </UserCardContext>,
    document.fullscreenElement ?? document.body,
  );
}

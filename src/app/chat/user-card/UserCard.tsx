import { createPortal } from 'react-dom';
import { UserCardContext } from '~/app/chat/user-card/UserCardContext';
import { UserCardIdentity } from '~/app/chat/user-card/UserCardIdentity';
import { UserCardHistory } from '~/app/chat/user-card/UserCardHistory';
import { Draggable } from '~/UI/Draggable';
import { useUserCard } from '~/app/chat/user-card/useUserCard';
import type { UserCardRequest } from '~/types/user';

export function UserCard({ request, onClose }: { request: UserCardRequest; onClose: () => void }): React.ReactPortal {
  const { position, ...context } = useUserCard(request, onClose);
  return createPortal(
    <UserCardContext value={context}>
      <Draggable
        className="zenx-user-card"
        initialPosition={position}
        keepInViewport
        onClose={onClose}
        outsideSelector=".zenx-select-menu"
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

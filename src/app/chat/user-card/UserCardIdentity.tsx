import type { PointerEventHandler } from 'react';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { UserCardHeader } from '~/app/chat/user-card/UserCardHeader';
import { UserCardModeration } from '~/app/chat/user-card/UserCardModeration';
import { useUserCardIdentity } from '~/app/chat/user-card/useUserCardIdentity';

export function UserCardIdentity({
  onDragStart,
}: {
  onDragStart: PointerEventHandler<HTMLElement>;
}): React.JSX.Element {
  const { request, channelSlug, canManage, history } = useUserCardContext();
  const identity = useUserCardIdentity();
  return (
    <>
      <UserCardHeader identity={identity} onDragStart={onDragStart} />
      {canManage && (
        <UserCardModeration
          channelSlug={channelSlug}
          sender={request.sender}
          initiallyBanned={identity.profile.value.banned || history.restricted}
        />
      )}
    </>
  );
}

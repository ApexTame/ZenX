import { useSyncExternalStore } from 'react';
import type { PointerEventHandler } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { UserCardHeader } from '~/app/chat/user-card/UserCardHeader';
import { UserCardModeration } from '~/app/chat/user-card/UserCardModeration';
import { useUserCardProfile } from '~/composables/useUserCardProfile';
import { hasActiveUserModeration } from '~/common/chat/userCardModel';

export function UserCardIdentity({
  onDragStart,
}: {
  onDragStart: PointerEventHandler<HTMLElement>;
}): React.JSX.Element {
  const { request, channelSlug, canManage } = useUserCardContext();
  const { timeline } = useChatContext();
  const profile = useUserCardProfile(request.sender, channelSlug);
  const restricted = useSyncExternalStore(
    (listener) => timeline.subscribeUserMessages(request.sender.id, listener),
    () => hasActiveUserModeration(timeline.getUserMessages(request.sender.id)),
    () => hasActiveUserModeration(timeline.getUserMessages(request.sender.id)),
  );
  return (
    <>
      <UserCardHeader profile={profile.value} profileLoading={profile.loading} onDragStart={onDragStart} />
      {canManage && (
        <UserCardModeration
          channelSlug={channelSlug}
          sender={request.sender}
          initiallyBanned={profile.value.banned || restricted}
        />
      )}
    </>
  );
}

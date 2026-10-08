import type { PointerEventHandler } from 'react';
import type { UserCardIdentityState } from '~/app/chat/user-card/useUserCardIdentity';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { Badges } from '~/app/chat/badges/Badges';
import { UserCardActions } from '~/app/chat/user-card/UserCardActions';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { Avatar } from '~/UI/Avatar';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

interface UserCardHeaderProps {
  identity: UserCardIdentityState;
  onDragStart: PointerEventHandler<HTMLElement>;
}

export function UserCardHeader({ identity, onDragStart }: UserCardHeaderProps): React.JSX.Element {
  const { canManageRoles, onClose } = useUserCardContext();
  const { sender, senderWithRoles, roleState, canGift, onGift } = identity;
  const { value: profile, loading: profileLoading } = identity.profile;
  const profileImageUrl = profile.profileImageUrl?.startsWith('//')
    ? `https:${profile.profileImageUrl}`
    : profile.profileImageUrl;
  const isLive = profile.isLive;
  const usernameStyle = useSevenTvUsernameStyle(sender);
  const giftLabel = `Gift a Sub to ${sender.username}`;
  return (
    <div className="zenx-user-card-identity" onPointerDown={onDragStart}>
      <Avatar
        className={isLive ? 'zenx-user-card-avatar live' : 'zenx-user-card-avatar'}
        userId={sender.id}
        username={sender.username}
        profileImageUrl={profileImageUrl}
        loading={profileLoading}
      >
        {isLive && <span className="zenx-user-card-live">LIVE</span>}
      </Avatar>
      <div className="zenx-user-card-user">
        <a
          href={`https://kick.com/${encodeURIComponent(sender.slug || sender.username)}`}
          target="_blank"
          rel="noreferrer"
          style={usernameStyle}
        >
          {sender.username}
        </a>
        <div className="zenx-user-card-badges">
          <Badges sender={senderWithRoles} />
        </div>
      </div>
      <UserCardActions
        canGift={canGift}
        canManageRoles={canManageRoles}
        giftLabel={giftLabel}
        roles={roleState.roles}
        busyRole={roleState.busyRole}
        onGift={onGift}
        onToggleRole={roleState.toggleRole}
        onClose={onClose}
      />
      <UserCardDetails profile={profile} />
      {canManageRoles && roleState.error && <span className="zenx-user-card-role-error">{roleState.error}</span>}
    </div>
  );
}

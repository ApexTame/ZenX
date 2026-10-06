import type { PointerEventHandler } from 'react';
import { useMemo } from 'react';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import type { KickChatSender } from '~/types/chat';

import type { UserCardProfile } from '~/types/user';
import { Badges } from '~/app/chat/badges/Badges';
import { UserCardActions } from '~/app/chat/user-card/UserCardActions';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { useUserCardRoles } from '~/composables/useUserCardRoles';
import { getBadgeLookupKeys } from '~/common/chat/badgePresentation';
import { Avatar } from '~/UI/Avatar';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { openGiftSubscriptionDialog } from '~/common/chat/userCardModel';

interface UserCardHeaderProps {
  profile: UserCardProfile;
  profileLoading: boolean;
  onDragStart: PointerEventHandler<HTMLElement>;
}

export function UserCardHeader({ profile, profileLoading, onDragStart }: UserCardHeaderProps): React.JSX.Element {
  const {
    request,
    history,
    channelSlug,
    channelId,
    chatroomId,
    currentUserId,
    subscriptionEnabled,
    canManageRoles,
    onClose,
  } = useUserCardContext();
  const sender = history.messages.at(-1)?.sender ?? request.sender;
  const profileImageUrl = profile.profileImageUrl?.startsWith('//')
    ? `https:${profile.profileImageUrl}`
    : profile.profileImageUrl;
  const isLive = profile.isLive;
  const usernameStyle = useSevenTvUsernameStyle(sender);
  const roleState = useUserCardRoles(channelSlug, request.sender, true);
  const canGift =
    channelId !== null &&
    chatroomId !== null &&
    currentUserId !== null &&
    subscriptionEnabled &&
    profile.isSubscribed !== true;
  const giftLabel = `Gift a Sub to ${sender.username}`;
  const openGiftDialog = (): void => {
    if (channelId === null || chatroomId === null) return;
    openGiftSubscriptionDialog(channelSlug, channelId, chatroomId, sender, onClose);
  };
  const senderWithRoles = useMemo<KickChatSender>(() => {
    const profileBadges = profile.badges ?? [];
    const profileBadgesV2 = profile.badgesV2 ?? [];
    const roleNames = new Set(['moderator', 'vip', 'og']);
    const sourceBadges = profileBadges.length ? profileBadges : sender.identity.badges;
    const sourceBadgesV2 = profileBadgesV2.length ? profileBadgesV2 : (sender.identity.badges_v2 ?? []);
    const badges = sourceBadges.filter((badge) => !getBadgeLookupKeys(badge).some((key) => roleNames.has(key)));
    const badgesV2 = sourceBadgesV2.filter(
      (badge) => !getBadgeLookupKeys({ type: badge.badge_type, text: badge.name }).some((key) => roleNames.has(key)),
    );
    if (roleState.roles.moderator) badges.push({ type: 'moderator', text: 'Moderator' });
    if (roleState.roles.vip) badges.push({ type: 'vip', text: 'VIP' });
    if (roleState.roles.og) badges.push({ type: 'og', text: 'OG' });
    return { ...sender, identity: { ...sender.identity, badges, badges_v2: badgesV2 } };
  }, [profile.badges, profile.badgesV2, roleState.roles, sender]);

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
        onGift={openGiftDialog}
        onToggleRole={roleState.toggleRole}
        onClose={onClose}
      />
      <UserCardDetails profile={profile} />
      {canManageRoles && roleState.error && <span className="zenx-user-card-role-error">{roleState.error}</span>}
    </div>
  );
}

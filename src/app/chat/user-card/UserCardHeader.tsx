import type { PointerEventHandler } from 'react';
import { useMemo } from 'react';
import type { KickChatSender } from '~/types/chat';
import type { KickChatBadge, KickChatBadgeImage } from '~/types/chat';
import type { UserCardProfile } from '~/types/userCard';
import { Badges } from '~/app/chat/badges/Badges';
import { UserCardActions } from '~/app/chat/user-card/UserCardActions';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { useUserCardRoles } from '~/composables/useUserCardRoles';
import { getBadgeLookupKeys } from '~/common/badges';
import { Avatar } from '~/app/settings/components/Avatar';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

interface UserCardHeaderProps {
  sender: KickChatSender;
  profileImageUrl: string | null;
  profileLoading: boolean;
  profileBadges: KickChatBadge[];
  profileBadgesV2: KickChatBadgeImage[];
  isLive: boolean;
  profile: UserCardProfile;
  channelSlug: string;
  canManageRoles: boolean;
  onClose: () => void;
  onDragStart: PointerEventHandler<HTMLElement>;
}

export function UserCardHeader({
  sender,
  profileImageUrl,
  profileLoading,
  profileBadges,
  profileBadgesV2,
  isLive,
  profile,
  channelSlug,
  canManageRoles,
  onClose,
  onDragStart,
}: UserCardHeaderProps): React.JSX.Element {
  const usernameStyle = useSevenTvUsernameStyle(sender);
  const roleState = useUserCardRoles(channelSlug, sender, true);
  const senderWithRoles = useMemo<KickChatSender>(() => {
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
  }, [profileBadges, profileBadgesV2, roleState.roles, sender]);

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
        canManageRoles={canManageRoles}
        roles={roleState.roles}
        busyRole={roleState.busyRole}
        onToggleRole={roleState.toggleRole}
        onClose={onClose}
      />
      <UserCardDetails profile={profile} />
      {canManageRoles && roleState.error && <span className="zenx-user-card-role-error">{roleState.error}</span>}
    </div>
  );
}

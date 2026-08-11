import type { PointerEventHandler } from 'react';
import { useMemo, useState } from 'react';
import defaultAvatarTwo from '~/assets/images/default-avatar-2.png';
import defaultAvatarFour from '~/assets/images/default-avatar-4.jpg';
import defaultAvatar from '~/assets/images/default.jpeg';
import defaultAvatarSix from '~/assets/images/default6-medium.png';
import type { KickChatSender } from '~/types/chat';
import type { KickChatBadge, KickChatBadgeImage } from '~/types/chat';
import type { UserCardProfile } from '~/types/userCard';
import { Badges } from '~/app/chat/badges/Badges';
import { UserCardActions } from '~/app/chat/user-card/UserCardActions';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { useUserCardRoles } from '~/composables/useUserCardRoles';
import { getBadgeLookupKeys } from '~/common/badges';

const defaultAvatars = [defaultAvatarTwo, defaultAvatarFour, defaultAvatar, defaultAvatarSix];
const bundledAvatars = new Map([
  ['default-avatar-2', defaultAvatarTwo],
  ['default-avatar-4', defaultAvatarFour],
  ['default', defaultAvatar],
  ['default6-medium', defaultAvatarSix],
]);

function getAvatarKey(value: string): string {
  const path = value.split(/[?#]/u, 1)[0].replace(/\\/gu, '/');
  const fileName = path.slice(path.lastIndexOf('/') + 1);
  const extension = fileName.lastIndexOf('.');
  return (extension > 0 ? fileName.slice(0, extension) : fileName).toLowerCase();
}

function getDefaultAvatar(userId: number): string {
  return defaultAvatars[Math.abs(Math.trunc(userId)) % defaultAvatars.length] ?? defaultAvatar;
}

function getProfileImages(profileImageUrl: string | null, userId: number): string[] {
  const fallback = getDefaultAvatar(userId);
  if (!profileImageUrl) return [fallback];
  const preferred = bundledAvatars.get(getAvatarKey(profileImageUrl)) ?? profileImageUrl;
  return preferred === fallback ? [preferred] : [preferred, fallback];
}

interface UserCardHeaderProps {
  sender: KickChatSender;
  profileImageUrl: string | null;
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
  profileBadges,
  profileBadgesV2,
  isLive,
  profile,
  channelSlug,
  canManageRoles,
  onClose,
  onDragStart,
}: UserCardHeaderProps): React.JSX.Element {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const avatarUrl = getProfileImages(profileImageUrl, sender.id).find((url) => !failedImages.includes(url));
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
      <span className={isLive ? 'zenx-user-card-avatar live' : 'zenx-user-card-avatar'}>
        {avatarUrl ? (
          <img
            className={defaultAvatars.includes(avatarUrl) ? 'bundled' : undefined}
            src={avatarUrl}
            alt={sender.username}
            referrerPolicy="no-referrer"
            onError={() => setFailedImages((current) => [...current, avatarUrl])}
          />
        ) : (
          sender.username.slice(0, 1).toUpperCase()
        )}
        {isLive && <span className="zenx-user-card-live">LIVE</span>}
      </span>
      <div className="zenx-user-card-user">
        <a
          href={`https://kick.com/${encodeURIComponent(sender.slug || sender.username)}`}
          target="_blank"
          rel="noreferrer"
          style={{ color: sender.identity.color || '#ffffff' }}
        >
          {sender.username}
        </a>
        <div className="zenx-user-card-badges">
          <Badges sender={senderWithRoles} />
        </div>
      </div>
      <UserCardActions
        sender={sender}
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

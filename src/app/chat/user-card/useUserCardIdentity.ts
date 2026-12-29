import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { useUserCardProfile } from '~/app/chat/user-card/useUserCardProfile';
import { useUserCardRoles } from '~/app/chat/user-card/useUserCardRoles';
import { openGiftSubscriptionDialog } from '~/app/chat/user-card/userCardModel';
import { getBadgeLookupKeys } from '~/common/chat/badgePresentation';

const roleNames = new Set(['moderator', 'vip', 'og']);

export function useUserCardIdentity() {
  const {
    request,
    history,
    channelSlug,
    channelId,
    chatroomId,
    currentUserId,
    subscriptionEnabled,
    canManageRoles,
    access,
    onClose,
  } = useUserCardContext();
  const profile = useUserCardProfile(request.sender, channelSlug);
  const sender = history.messages.at(-1)?.sender ?? request.sender;
  const roleSender = {
    ...sender,
    identity: {
      ...sender.identity,
      badges: profile.value.badges?.length ? profile.value.badges : sender.identity.badges,
      badges_v2: profile.value.badgesV2?.length ? profile.value.badgesV2 : sender.identity.badges_v2,
    },
  };
  const roleState = useUserCardRoles(channelSlug, roleSender, canManageRoles ? access.signal : null);
  const canGift =
    channelId !== null &&
    chatroomId !== null &&
    currentUserId !== null &&
    subscriptionEnabled &&
    profile.value.isSubscribed === false;
  const badges = roleSender.identity.badges.filter(
    (badge) => !getBadgeLookupKeys(badge).some((key) => roleNames.has(key)),
  );
  const badgesV2 = (roleSender.identity.badges_v2 ?? []).filter(
    (badge) => !getBadgeLookupKeys({ type: badge.badge_type, text: badge.name }).some((key) => roleNames.has(key)),
  );
  if (roleState.roles.moderator) badges.push({ type: 'moderator', text: 'Moderator' });
  if (roleState.roles.vip) badges.push({ type: 'vip', text: 'VIP' });
  if (roleState.roles.og) badges.push({ type: 'og', text: 'OG' });
  const senderWithRoles = { ...sender, identity: { ...sender.identity, badges, badges_v2: badgesV2 } };
  const onGift = (): void => {
    if (!canGift || channelId === null || chatroomId === null) return;
    openGiftSubscriptionDialog(channelSlug, channelId, chatroomId, sender, onClose);
  };

  return { profile, sender, senderWithRoles, roleState, canGift, onGift };
}

export type UserCardIdentityState = ReturnType<typeof useUserCardIdentity>;

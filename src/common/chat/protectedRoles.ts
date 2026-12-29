import { getBadgeLookupKeys } from '~/common/chat/badgePresentation';
import type { ChatMessage } from '~/types/chat';

export type ProtectedRoleLevel = 'mods' | 'vips' | 'subs';

const staffRoles = new Set(['moderator', 'mod', 'broadcaster', 'staff', 'admin', 'superadmin']);
const vipRoles = new Set(['vip', 'og', 'founder']);
const subscriberRoles = new Set(['subscriber', 'subgifter']);

export function isStaffOrMod(message: ChatMessage): boolean {
  return isProtectedChatter(message, 'mods');
}

export function isProtectedChatter(message: ChatMessage, level: ProtectedRoleLevel): boolean {
  const { badges, badges_v2, fallbackBadgeNamesV2 } = message.sender.identity;
  const matches = (key: string): boolean =>
    staffRoles.has(key) || (level !== 'mods' && vipRoles.has(key)) || (level === 'subs' && subscriberRoles.has(key));
  const matchesBadge = (type: string, text = '') => getBadgeLookupKeys({ type, text }).some(matches);
  // Only V2 badge names carry role information. Legacy text is a display label.
  if (badges.some(({ type }) => matchesBadge(type))) return true;
  if (fallbackBadgeNamesV2?.some((name) => matchesBadge(name))) return true;
  return badges_v2?.some(({ badge_type, name }) => matchesBadge(badge_type, name)) ?? false;
}

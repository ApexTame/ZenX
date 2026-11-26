import type { ChatMessage } from '~/types/chat';

export type ProtectedRoleLevel = 'mods' | 'vips' | 'subs';

const StaffBadgePattern = /^(?:moderator|mod|broadcaster|staff|admin|super_admin)$/iu;
const VipBadgePattern = /^(?:vip|og|founder)$/iu;
const SubBadgePattern = /^(?:subscriber|sub_gifter)$/iu;

function hasMatchingBadge(message: ChatMessage, pattern: RegExp): boolean {
  const { badges, badges_v2 } = message.sender.identity;
  if (badges.some((badge) => pattern.test(badge.type))) return true;
  return badges_v2?.some((badge) => pattern.test(badge.badge_type) || pattern.test(badge.name)) ?? false;
}

export function isStaffOrMod(message: ChatMessage): boolean {
  return hasMatchingBadge(message, StaffBadgePattern);
}

export function isProtectedChatter(message: ChatMessage, level: ProtectedRoleLevel): boolean {
  if (isStaffOrMod(message)) return true;
  if (level === 'vips' || level === 'subs') {
    if (hasMatchingBadge(message, VipBadgePattern)) return true;
  }
  if (level === 'subs') {
    if (hasMatchingBadge(message, SubBadgePattern)) return true;
  }
  return false;
}

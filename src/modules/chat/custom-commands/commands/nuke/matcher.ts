import type { ChatMessage } from '~/types/chat';
import { compileChatRegex, normalizeChatText } from '../../patterns';
import type { NukeProtectRoles } from './types';

const StaffBadgePattern = /^(?:moderator|mod|broadcaster|staff|admin|super_admin)$/iu;
const VipBadgePattern = /^(?:vip|og|founder)$/iu;
const SubBadgePattern = /^(?:subscriber|sub_gifter)$/iu;
const MaxMessageLength = 2000;

function hasMatchingBadge(message: ChatMessage, pattern: RegExp): boolean {
  const { badges, badges_v2 } = message.sender.identity;
  if (badges.some((badge) => pattern.test(badge.type))) return true;
  return badges_v2?.some((badge) => pattern.test(badge.badge_type) || pattern.test(badge.name)) ?? false;
}

export function isStaffOrMod(message: ChatMessage): boolean {
  return hasMatchingBadge(message, StaffBadgePattern);
}

export function isProtectedChatter(message: ChatMessage, level: NukeProtectRoles): boolean {
  if (isStaffOrMod(message)) return true;
  if (level === 'vips' || level === 'subs') {
    if (hasMatchingBadge(message, VipBadgePattern)) return true;
  }
  if (level === 'subs') {
    if (hasMatchingBadge(message, SubBadgePattern)) return true;
  }
  return false;
}

function stripOuterQuotes(pattern: string): string {
  if (pattern.length >= 2 && (pattern[0] === '"' || pattern[0] === "'") && pattern[pattern.length - 1] === pattern[0]) {
    return pattern.slice(1, -1).replace(/\\(["'\\])/gu, '$1');
  }
  return pattern;
}

export function compileNukeMatcher(pattern: string): (message: ChatMessage) => boolean {
  if (pattern.startsWith('/')) {
    const regex = compileChatRegex(pattern);
    return (message) => message.content.length <= MaxMessageLength && regex.test(message.content);
  }

  const target = normalizeChatText(stripOuterQuotes(pattern));
  if (target.length < 2) throw new Error('Enter at least 2 characters for a phrase pattern.');
  if (target.length > MaxMessageLength) throw new Error('Patterns can contain at most 2,000 characters.');

  return (message) => message.content.length <= MaxMessageLength && normalizeChatText(message.content).includes(target);
}

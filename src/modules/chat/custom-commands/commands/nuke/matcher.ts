import type { ChatMessage } from '~/types/chat';
import { compileChatRegex, normalizeChatText } from '~/common/chat/chatPatterns';
export { isProtectedChatter, isStaffOrMod } from '~/common/chat/protectedRoles';

const MaxMessageLength = 2000;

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

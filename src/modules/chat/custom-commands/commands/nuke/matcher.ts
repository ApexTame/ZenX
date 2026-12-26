import type { ChatMessage } from '~/types/chat';
import { compileChatRegex, normalizeChatText } from '~/common/chat/chatPatterns';
import { unquote } from './parse';
export { isProtectedChatter, isStaffOrMod } from '~/common/chat/protectedRoles';

const MaxMessageLength = 2000;

export function compileNukeMatcher(pattern: string): (message: ChatMessage) => boolean {
  if (pattern.startsWith('/')) {
    const regex = compileChatRegex(pattern);
    return (message) => message.content.length <= MaxMessageLength && regex.test(message.content);
  }

  const target = normalizeChatText(unquote(pattern));
  if (target.length < 2) throw new Error('Enter at least 2 characters for a phrase pattern.');
  if (target.length > MaxMessageLength) throw new Error('Patterns can contain at most 2,000 characters.');

  return (message) => message.content.length <= MaxMessageLength && normalizeChatText(message.content).includes(target);
}

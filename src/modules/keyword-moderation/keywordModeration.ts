import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import type { KeywordModerationRule, KeywordRuleMatch } from '~/types/moderation';
import { banUserAcrossChannels, timeoutUserAcrossChannels } from '~/lib/moderation';
import { getModeratedChannels } from '~/db/moderation';

export type KeywordActionResult = 'applied' | 'blocked' | 'not-ready';

export function applyKeywordRuleAction(
  moderation: ModerationController,
  message: ChatMessage,
  match: KeywordRuleMatch,
  channelSlug: string,
): KeywordActionResult {
  if (!moderation.access.canModerate) return 'not-ready';

  if (match.action === 'delete') {
    moderation.delete(message);
    return 'applied';
  }

  if (!moderation.canModerate(message)) return 'blocked';
  if (match.action === 'timeout') moderation.timeout(message, match.timeoutMinutes);
  else moderation.ban(message);

  if (match.crossChannelAction) {
    const channels = match.channelSlugs.length ? Promise.resolve(match.channelSlugs) : getModeratedChannels();
    void channels.then((channelSlugs) => {
      if (match.action === 'timeout') {
        return timeoutUserAcrossChannels(
          channelSlugs,
          channelSlug,
          message.sender.id,
          message.sender.username,
          match.timeoutMinutes,
        );
      }
      return banUserAcrossChannels(channelSlugs, channelSlug, message.sender.id, message.sender.username);
    });
  }
  return 'applied';
}

export function createKeywordRule(channelSlug: string): KeywordModerationRule {
  return {
    id: crypto.randomUUID(),
    phrase: '',
    matchMode: 'contains',
    action: 'delete',
    timeoutMinutes: 10,
    scope: 'channel',
    channelSlug,
    enabled: true,
    note: '',
  };
}

import type { KeywordRuleMatch } from '~/modules/chat/keyword-moderation/keywordRules';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import { banUserAcrossChannels, timeoutUserAcrossChannels } from '~/lib/Kick/moderation';
import { getModeratedChannels } from '~/db/moderation';
import { log } from '~/lib/logger';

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
    void channels
      .then((channels) => {
        if (match.action === 'timeout') {
          return timeoutUserAcrossChannels(
            channels,
            channelSlug,
            message.sender.id,
            message.sender.username,
            match.timeoutMinutes,
          );
        }
        return banUserAcrossChannels(channels, channelSlug, message.sender.id, message.sender.username);
      })
      .catch((error: unknown) => log.warn('Could not apply a shared moderation rule', error));
  }
  return 'applied';
}

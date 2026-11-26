import { isProtectedChatter } from '~/common/chat/protectedRoles';
import type { ModerationController } from '~/composables/useModeration';
import { getModeratedChannels } from '~/db/moderation';
import { banUserAcrossChannels, timeoutUserAcrossChannels } from '~/lib/Kick/moderation';
import { log } from '~/lib/logger';
import type { ChatMessage } from '~/types/chat';
import type { KeywordRuleMatch } from './rules';

export type KeywordActionResult = 'applied' | 'deduped' | 'protected' | 'not-ready';

const UserActionCooldownMs = 10_000;
const MaxTrackedActions = 400;

/**
 * Applies matched keyword moderation actions with built-in role protection,
 * short per-user deduplication against spam bursts, and structured console logging.
 */
export function createKeywordExecutor() {
  const recentActions = new Map<string, number>();

  const pruneRecent = (now: number): void => {
    if (recentActions.size < MaxTrackedActions) return;
    for (const [key, timestamp] of recentActions) {
      if (now - timestamp > UserActionCooldownMs) recentActions.delete(key);
    }
  };

  return {
    clear(): void {
      recentActions.clear();
    },

    apply(
      moderation: ModerationController,
      message: ChatMessage,
      match: KeywordRuleMatch,
      channelSlug: string,
    ): KeywordActionResult {
      if (!moderation.access.canModerate) return 'not-ready';
      if (isProtectedChatter(message, match.protectRoles) || !moderation.canModerate(message)) {
        log.info(`[KeywordMod] Skipped protected user ${message.sender.username} in #${channelSlug}`, {
          rule: match.label,
          action: match.action,
        });
        return 'protected';
      }

      const now = Date.now();
      const dedupeKey =
        match.action === 'delete'
          ? `delete:${channelSlug}:${message.id}`
          : `${match.action}:${channelSlug}:${message.sender.id}`;
      const previous = recentActions.get(dedupeKey);
      if (previous !== undefined && now - previous < UserActionCooldownMs) {
        return 'deduped';
      }

      pruneRecent(now);
      recentActions.set(dedupeKey, now);

      if (match.action === 'delete') {
        moderation.delete(message);
      } else if (match.action === 'timeout') {
        moderation.timeout(message, match.timeoutMinutes, match.reason);
      } else {
        moderation.ban(message, match.reason);
      }

      log.info(`[KeywordMod] Applied ${match.action} to ${message.sender.username} in #${channelSlug}`, {
        rule: match.label,
        timeoutMinutes: match.action === 'timeout' ? match.timeoutMinutes : undefined,
        crossChannel: match.crossChannelAction,
      });

      if (match.crossChannelAction) {
        const channelsPromise = match.channelSlugs.length
          ? Promise.resolve(match.channelSlugs)
          : getModeratedChannels();
        channelsPromise
          .then((channels) =>
            match.action === 'timeout'
              ? timeoutUserAcrossChannels(
                  channels,
                  channelSlug,
                  message.sender.id,
                  message.sender.username,
                  match.timeoutMinutes,
                )
              : banUserAcrossChannels(channels, channelSlug, message.sender.id, message.sender.username),
          )
          .then((results) => {
            if (!results.length) return;
            log.info(`[KeywordMod] Cross-channel ${match.action} finished for ${message.sender.username}`, {
              rule: match.label,
              succeeded: results.filter((entry) => entry.success).length,
              total: results.length,
            });
          })
          .catch((error: unknown) => {
            log.info(`[KeywordMod] Cross-channel ${match.action} skipped for ${message.sender.username}`, error);
          });
      }

      return 'applied';
    },
  };
}

import { isProtectedChatter } from '~/common/chat/protectedRoles';
import type { ModerationController } from '~/composables/useModeration';
import { getModeratedChannels } from '~/db/moderation';
import { withTimeoutSignal } from '~/lib/http';
import { getChannelUser } from '~/lib/Kick/getUser';
import { banUserAcrossChannels, timeoutUserAcrossChannels } from '~/lib/Kick/moderation';
import { log } from '~/lib/logger';
import type { ChatMessage } from '~/types/chat';
import type { KeywordRuleMatch } from './rules';

export type KeywordActionResult = 'dispatched' | 'deduped' | 'protected' | 'not-ready' | 'unavailable';

const UserActionCooldownMs = 10_000;

/**
 * Applies matched keyword moderation actions with built-in role protection,
 * short per-user deduplication against spam bursts, and structured console logging.
 */
export function createKeywordExecutor() {
  const inFlight = new Set<string>();
  const recentActions = new Map<string, number>();
  let expiryTimer: number | undefined;
  let lifetime = new AbortController();

  // Confirmations are inserted in expiry order. One timer covers the whole burst.
  const expireActions = (): void => {
    expiryTimer = undefined;
    const now = performance.now();
    for (const [key, expires] of recentActions) {
      if (expires > now) {
        expiryTimer = window.setTimeout(expireActions, Math.ceil(expires - now));
        break;
      }
      recentActions.delete(key);
    }
  };

  const execute = async (
    moderation: ModerationController,
    message: ChatMessage,
    match: KeywordRuleMatch,
    channelSlug: string,
    key: string,
    lifetimeSignal: AbortSignal,
  ): Promise<void> => {
    const { signal: session, userId } = moderation.access;
    if (!session || !userId) return;
    const signal = match.crossChannelAction ? AbortSignal.any([session, lifetimeSignal]) : session;
    let channels: string[] = [];
    if (match.crossChannelAction) {
      try {
        channels = match.channelSlugs.length ? match.channelSlugs : await getModeratedChannels();
      } catch (error) {
        if (!signal.aborted) log.warn('[KeywordMod] Could not load moderated channels. Shared action skipped.', error);
        return;
      }
      if (signal.aborted) return;
    }

    let confirmed: boolean;
    if (match.action === 'delete') confirmed = await moderation.delete(message);
    else if (match.action === 'timeout')
      confirmed = await moderation.timeout(message, match.timeoutMinutes, match.reason);
    else confirmed = await moderation.ban(message, match.reason);
    if (!confirmed || signal.aborted || lifetimeSignal.aborted) return;

    recentActions.set(key, performance.now() + UserActionCooldownMs);
    if (expiryTimer === undefined) expiryTimer = window.setTimeout(expireActions, UserActionCooldownMs);
    log.info(`[KeywordMod] Applied ${match.action} to ${message.sender.username} in #${channelSlug}`, {
      rule: match.label,
      timeoutMinutes: match.action === 'timeout' ? match.timeoutMinutes : undefined,
      crossChannel: match.crossChannelAction,
    });

    if (!channels.length) return;
    const { id, username } = message.sender;
    const options = {
      reason: match.sharedReason,
      signal,
      operatorId: userId,
      canTarget: async (channel: string): Promise<boolean> => {
        const sender = await getChannelUser(channel, username, withTimeoutSignal(10_000, signal), true);
        return (
          sender.id === id &&
          sender.username.toLowerCase() === username.toLowerCase() &&
          !isProtectedChatter({ ...message, sender }, match.protectRoles)
        );
      },
    };
    const results =
      match.action === 'timeout'
        ? await timeoutUserAcrossChannels(channels, channelSlug, id, username, match.timeoutMinutes, options)
        : await banUserAcrossChannels(channels, channelSlug, id, username, options);
    if (!signal.aborted && results.length) {
      log.info(`[KeywordMod] Cross-channel ${match.action} finished for ${username}`, {
        rule: match.label,
        succeeded: results.filter((entry) => entry.success).length,
        total: results.length,
      });
    }
  };

  return {
    clear(): void {
      lifetime.abort();
      lifetime = new AbortController();
      window.clearTimeout(expiryTimer);
      expiryTimer = undefined;
      inFlight.clear();
      recentActions.clear();
    },

    apply(
      moderation: ModerationController,
      message: ChatMessage,
      match: KeywordRuleMatch,
      channelSlug: string,
    ): KeywordActionResult {
      if (moderation.access.signal?.aborted) return 'unavailable';
      if (moderation.access.status === 'loading') return 'not-ready';
      if (!moderation.access.canModerate) return 'unavailable';
      if (isProtectedChatter(message, match.protectRoles) || !moderation.canModerate(message)) {
        log.info(`[KeywordMod] Skipped protected user ${message.sender.username} in #${channelSlug}`, {
          rule: match.label,
          action: match.action,
        });
        return 'protected';
      }

      const dedupeKey =
        match.action === 'delete'
          ? `delete:${channelSlug}:${message.id}`
          : `${match.action}:${channelSlug}:${message.sender.id}`;
      if (inFlight.has(dedupeKey) || (recentActions.get(dedupeKey) ?? 0) > performance.now()) return 'deduped';
      recentActions.delete(dedupeKey);
      inFlight.add(dedupeKey);
      const { signal } = lifetime;
      execute(moderation, message, match, channelSlug, dedupeKey, signal)
        .catch((error: unknown) => {
          if (!signal.aborted && !moderation.access.signal?.aborted) log.warn('[KeywordMod] Action failed.', error);
        })
        .finally(() => {
          if (!signal.aborted) inFlight.delete(dedupeKey);
        });
      return 'dispatched';
    },
  };
}

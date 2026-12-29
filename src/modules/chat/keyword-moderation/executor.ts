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
const MaxWaitingMatches = 500;

interface KeywordTask {
  id: string;
  controller: AbortController;
  waiting?: Map<string, () => void>;
}

/**
 * Applies matched keyword moderation actions with built-in role protection,
 * short per-user deduplication against spam bursts, and structured console logging.
 */
export function createKeywordExecutor() {
  const inFlight = new Map<string, KeywordTask>();
  const activeMessages = new Map<string, KeywordTask>();
  const recentActions = new Map<string, number>();
  let expiryTimer: number | undefined;

  const cancelMessage = (id: string): void => {
    const task = activeMessages.get(id);
    if (!task) return;
    if (task.id === id) task.controller.abort();
    else {
      activeMessages.delete(id);
      task.waiting?.delete(id);
    }
  };

  const clearWaiting = (task: KeywordTask): void => {
    if (!task.waiting) return;
    for (const id of task.waiting.keys()) activeMessages.delete(id);
    task.waiting = undefined;
  };

  const cancelPending = (): void => {
    for (const task of inFlight.values()) {
      task.controller.abort();
      clearWaiting(task);
    }
  };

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
    messageSignal: AbortSignal,
  ): Promise<void> => {
    const { signal: session, userId } = moderation.access;
    if (!session || !userId) return;
    const signal = match.crossChannelAction ? AbortSignal.any([session, messageSignal]) : session;
    let channels: string[] = [];
    if (match.crossChannelAction) {
      try {
        channels = await getModeratedChannels();
      } catch (error) {
        if (!signal.aborted) log.warn('[KeywordMod] Could not load moderated channels. Shared action skipped.', error);
        return;
      }
      if (signal.aborted) return;
    }

    // Stop new attempts after cancellation, but still process a local request that Kick already accepted.
    const canDispatch = (): boolean => !messageSignal.aborted;
    let confirmed: boolean;
    if (match.action === 'delete') confirmed = await moderation.delete(message, canDispatch);
    else if (match.action === 'timeout')
      confirmed = await moderation.timeout(message, match.timeoutMinutes, match.reason, canDispatch);
    else if (match.action === 'ban') confirmed = await moderation.ban(message, match.reason, canDispatch);
    else return;
    if (!confirmed || session.aborted || inFlight.get(key)?.controller.signal !== messageSignal) return;

    // Once accepted, a restriction still counts against the cooldown even if the source was deleted.
    recentActions.set(key, performance.now() + UserActionCooldownMs);
    if (expiryTimer === undefined) expiryTimer = window.setTimeout(expireActions, UserActionCooldownMs);
    if (messageSignal.aborted) return;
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

  const executor = {
    cancelMessage,
    cancelPending,
    clear(): void {
      cancelPending();
      activeMessages.clear();
      inFlight.clear();
      window.clearTimeout(expiryTimer);
      expiryTimer = undefined;
      recentActions.clear();
    },

    apply(
      moderation: ModerationController,
      message: ChatMessage,
      match: KeywordRuleMatch,
      channelSlug: string,
    ): KeywordActionResult {
      if (message.moderationState === 'deleted' || moderation.access.signal?.aborted) return 'unavailable';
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
      if (activeMessages.has(message.id) || (recentActions.get(dedupeKey) ?? 0) > performance.now()) return 'deduped';
      const current = inFlight.get(dedupeKey);
      if (current) {
        // A removal can invalidate any subset of a burst before the first match runs.
        const waiting = (current.waiting ??= new Map());
        if (waiting.size >= MaxWaitingMatches) cancelMessage(waiting.keys().next().value!);
        waiting.set(message.id, () => executor.apply(moderation, message, match, channelSlug));
        activeMessages.set(message.id, current);
        return 'deduped';
      }
      recentActions.delete(dedupeKey);
      const task: KeywordTask = { id: message.id, controller: new AbortController() };
      activeMessages.set(message.id, task);
      inFlight.set(dedupeKey, task);
      const { signal } = task.controller;
      execute(moderation, message, match, channelSlug, dedupeKey, signal)
        .catch((error: unknown) => {
          if (!signal.aborted && !moderation.access.signal?.aborted) log.warn('[KeywordMod] Action failed.', error);
        })
        .finally(() => {
          if (inFlight.get(dedupeKey) !== task) return;
          activeMessages.delete(message.id);
          inFlight.delete(dedupeKey);
          const waiting = task.waiting;
          clearWaiting(task);
          if (signal.aborted && waiting && !recentActions.has(dedupeKey)) {
            for (const resume of waiting.values()) resume();
          }
        });
      return 'dispatched';
    },
  };
  return executor;
}

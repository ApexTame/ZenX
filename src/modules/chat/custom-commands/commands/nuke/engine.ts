import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { formatLocaleNumber } from '~/common/locale';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { banUser, deleteMessage, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { log } from '~/lib/logger';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import { NukeHistoryStore } from './historyStore';
import { compileNukeMatcher, isProtectedChatter, isStaffOrMod } from './matcher';
import { NukeRateLimiter } from './rateLimiter';
import { formatDurationShort, formatTimeoutShort } from './settings';
import type { NukePreview, NukeRequest, NukeSnapshot, NukeWatchSnapshot } from './types';
import { NukeUndoStore } from './undoStore';
import type { UndoBatch, UndoRestriction } from './undoStore';

interface ActiveWatch {
  id: number;
  request: NukeRequest;
  matcher: (message: ChatMessage) => boolean;
  queue: ChatMessage[];
  nextIndex: number;
  seenTargets: Set<string>;
  abortController: AbortController;
  notifyQueue: (() => void) | null;
  watchUntil: number;
  watchTimer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  succeeded: number;
  failed: number;
  skipped: number;
  undoBatch: UndoBatch | null;
}

interface ChannelSession {
  attachedHosts: number;
  nextRunId: number;
  watches: Map<number, ActiveWatch>;
  undoStore: NukeUndoStore;
  undoing: boolean;
  undoAbort: AbortController | null;
  limiter: NukeRateLimiter;
  listeners: Set<() => void>;
  snapshot: NukeSnapshot;
}

export interface NukeEngineOptions {
  channel: string;
  chatroomId: number;
  timeline: ChatTimeline;
  canRun: () => boolean;
  canModerate: (message: ChatMessage) => boolean;
  moderator: () => string;
  notice: (message: string) => void;
  onAction: (message: ChatMessage, state: ChatModerationState | null, request: NukeRequest, id: string) => void;
}

const sessions = new Map<string, ChannelSession>();
const MaxConcurrentWatches = 5;
const MaxConcurrencyPerWatch = 3;
const RequestTimeoutMs = 15_000;
const MaxRetriesOn429 = 2;

function buildSnapshot(session: ChannelSession): NukeSnapshot {
  const watches: NukeWatchSnapshot[] = [];
  for (const watch of session.watches.values()) {
    watches.push({
      id: watch.id,
      action: watch.request.action,
      timeoutMinutes: watch.request.timeoutMinutes,
      pattern: watch.request.pattern,
      startedAt: watch.startedAt,
      watchUntil: watch.watchUntil,
      succeeded: watch.succeeded,
      failed: watch.failed,
      pending: Math.max(0, watch.queue.length - watch.nextIndex),
      rateLimited: session.limiter.isBackingOff,
    });
  }

  return { watches, undoStack: session.undoStore.getSummaries(), undoing: session.undoing };
}

function getOrCreateSession(channel: string): ChannelSession {
  const existing = sessions.get(channel);
  if (existing) return existing;

  const session: ChannelSession = {
    attachedHosts: 0,
    nextRunId: 1,
    watches: new Map(),
    undoStore: new NukeUndoStore(),
    undoing: false,
    undoAbort: null,
    limiter: new NukeRateLimiter(),
    listeners: new Set(),
    snapshot: { watches: [], undoStack: [], undoing: false },
  };
  sessions.set(channel, session);
  return session;
}

function notifySession(session: ChannelSession): void {
  session.snapshot = buildSnapshot(session);
  session.listeners.forEach((listener) => listener());
}

function formatCompletionNotice(watch: ActiveWatch): string {
  const { action, timeoutMinutes, pattern } = watch.request;
  const count = formatLocaleNumber(watch.succeeded);
  let summary: string;

  if (action === 'delete') {
    summary = `Deleted ${count} ${watch.succeeded === 1 ? 'message' : 'messages'} matching ${pattern}.`;
  } else if (action === 'ban') {
    summary = `Banned ${count} ${watch.succeeded === 1 ? 'user' : 'users'} matching ${pattern}.`;
  } else {
    summary = `Timed out ${count} ${watch.succeeded === 1 ? 'user' : 'users'} matching ${pattern} for ${formatTimeoutShort(timeoutMinutes)}.`;
  }

  if (action !== 'delete' && watch.undoBatch && watch.undoBatch.restrictions.size > 0) {
    return `${summary} Undo with /undo.`;
  }
  return summary;
}

export function createNukeEngine(options: NukeEngineOptions) {
  const channel = options.channel.toLowerCase();
  const session = getOrCreateSession(channel);
  session.attachedHosts += 1;

  const history = new NukeHistoryStore();
  let disposed = false;

  const persistModeration = async (message: ChatMessage, state: ChatModerationState | null): Promise<void> => {
    if (state === null) await clearModeratedUser(channel, message.sender.username);
    else if (state === 'deleted') await hideModeratedMessage(channel, message.id);
    else await hideModeratedUser(channel, message.sender.username);
  };

  const canTargetMessage = (message: ChatMessage, request: NukeRequest): boolean => {
    const current = history.get(message.id) ?? message;
    return (
      !current.moderationState && !isProtectedChatter(current, request.protectRoles) && options.canModerate(current)
    );
  };

  function receiveMessages(messages: ChatMessage[]): void {
    if (disposed) return;
    const now = Date.now();
    history.archive(messages, now);
    if (!session.watches.size) return;

    let enqueuedAny = false;
    for (const watch of session.watches.values()) {
      if (watch.watchUntil <= now || watch.abortController.signal.aborted) continue;
      const startedFloor = Math.floor(watch.startedAt / 1000) * 1000;
      const newlyQueued: string[] = [];

      for (const message of messages) {
        const timestamp = Date.parse(message.createdAt);
        if (timestamp < startedFloor || timestamp > now + 5000 || !watch.matcher(message)) continue;
        const key = watch.request.action === 'delete' ? message.id : String(message.sender.id);
        if (watch.seenTargets.has(key) || !canTargetMessage(message, watch.request)) continue;
        watch.seenTargets.add(key);
        watch.queue.push(message);
        newlyQueued.push(message.sender.username);
      }

      if (newlyQueued.length) {
        enqueuedAny = true;
        log.info(`[Nuke #${watch.id}] Queued ${newlyQueued.length} live match(es) in #${channel}`, {
          pattern: watch.request.pattern,
          users: newlyQueued,
        });
        watch.notifyQueue?.();
      }
    }

    if (enqueuedAny) notifySession(session);
  }

  function receiveModeration(action: ChatModerationAction): void {
    if (action.kind === 'clear') {
      if (!action.prevented) history.clear();
      return;
    }
    history.applyModeration(action);
    if (action.kind !== 'deleted' && !action.id.startsWith('zenx-nuke-')) {
      if (session.undoStore.handleModerationEvent(action, options.moderator())) notifySession(session);
    }
  }

  async function applyWithRetry(request: NukeRequest, message: ChatMessage, signal: AbortSignal): Promise<void> {
    const { id, username } = message.sender;

    for (let attempt = 0; attempt <= MaxRetriesOn429; attempt += 1) {
      const acquired = await session.limiter.acquire(signal);
      if (!acquired || signal.aborted) throw new Error('Cancelled.');

      const perRequest = new AbortController();
      const abort = (): void => perRequest.abort();
      signal.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, RequestTimeoutMs);

      try {
        if (request.action === 'delete') await deleteMessage(options.chatroomId, message.id, perRequest.signal);
        else if (request.action === 'ban') await banUser(channel, id, username, perRequest.signal, request.reason);
        else await timeoutUser(channel, id, username, request.timeoutMinutes, perRequest.signal, request.reason);
        session.limiter.recordSuccess();
        return;
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Kick rejected the action.';
        if (!signal.aborted && /\(429\)/u.test(detail) && attempt < MaxRetriesOn429) {
          const delayMs = session.limiter.recordRateLimit();
          log.info(`[Nuke] Rate limited (429) in #${channel}; backing off ${delayMs}ms`, {
            username,
            attempt: attempt + 1,
          });
          notifySession(session);
          continue;
        }
        throw error;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      }
    }
  }

  async function processTarget(watch: ActiveWatch, message: ChatMessage): Promise<boolean> {
    if (!canTargetMessage(message, watch.request)) {
      watch.skipped += 1;
      return true;
    }

    const restriction: UndoRestriction = {
      message,
      state: watch.request.action === 'ban' ? 'banned' : 'timedout',
      duration: watch.request.timeoutMinutes * 60,
      startedAt: Date.now(),
      echo: null,
      replaced: false,
    };
    if (watch.request.action !== 'delete') session.undoStore.addPending(message.sender.id, restriction);

    try {
      await applyWithRetry(watch.request, message, watch.abortController.signal);
      watch.succeeded += 1;

      const state: ChatModerationState =
        watch.request.action === 'delete' ? 'deleted' : watch.request.action === 'ban' ? 'banned' : 'timedout';

      if (watch.request.action !== 'delete') {
        watch.undoBatch ??= {
          id: watch.id,
          pattern: watch.request.pattern,
          action: watch.request.action,
          createdAt: Date.now(),
          restrictions: new Map(),
        };
        session.undoStore.recordRestriction(watch.undoBatch, message.sender.id, restriction);
      }

      try {
        options.onAction(message, state, watch.request, `zenx-nuke-${watch.startedAt}-${message.id}`);
      } catch (uiError) {
        log.info(`[Nuke #${watch.id}] Local chat view update skipped for ${message.sender.username}`, uiError);
      }
      persistModeration(message, state).catch(() => undefined);
      notifySession(session);
      return true;
    } catch (error) {
      watch.failed += 1;
      const detail = error instanceof Error ? error.message : 'Kick rejected the action.';
      log.info(`[Nuke #${watch.id}] Skipped target ${message.sender.username} (${watch.request.action})`, { detail });
      if (watch.abortController.signal.aborted || /\((?:401|403)\)/u.test(detail)) {
        watch.abortController.abort();
        return false;
      }
      notifySession(session);
      return true;
    } finally {
      session.undoStore.removePending(message.sender.id);
    }
  }

  async function executeWatch(watch: ActiveWatch): Promise<void> {
    const signal = watch.abortController.signal;
    const worker = async (): Promise<void> => {
      while (!signal.aborted) {
        if (!options.canRun()) {
          log.info(`[Nuke #${watch.id}] Stopping: moderator access unavailable in #${channel}`);
          watch.abortController.abort();
          break;
        }
        const target = watch.nextIndex < watch.queue.length ? watch.queue[watch.nextIndex++]! : null;
        if (!target) break;
        if (!(await processTarget(watch, target))) break;
      }
    };

    try {
      while (!signal.aborted) {
        if (watch.nextIndex < watch.queue.length) {
          const lanes = Math.min(MaxConcurrencyPerWatch, watch.queue.length - watch.nextIndex);
          await Promise.all(Array.from({ length: lanes }, worker));
          continue;
        }
        if (watch.watchUntil <= Date.now()) break;
        await new Promise<void>((resolve) => {
          watch.notifyQueue = resolve;
        });
        watch.notifyQueue = null;
      }
    } finally {
      if (watch.watchTimer) clearTimeout(watch.watchTimer);
      session.watches.delete(watch.id);
      notifySession(session);
      log.info(`[Nuke #${watch.id}] Finished in #${channel}`, {
        action: watch.request.action,
        pattern: watch.request.pattern,
        succeeded: watch.succeeded,
        failed: watch.failed,
        skipped: watch.skipped,
        remaining: Math.max(0, watch.queue.length - watch.nextIndex),
        aborted: watch.abortController.signal.aborted,
        durationMs: Date.now() - watch.startedAt,
      });
      if (!disposed) options.notice(formatCompletionNotice(watch));
      if (!session.attachedHosts && !session.watches.size && !session.undoing) sessions.delete(channel);
    }
  }

  const unsubscribeMessages = options.timeline.subscribeMessages(receiveMessages);
  const unsubscribeModeration = options.timeline.subscribeModeration(receiveModeration);
  const historyTimer = setInterval(() => history.prune(), 30_000);

  return {
    getSnapshot: (): NukeSnapshot => session.snapshot,

    subscribe(listener: () => void): () => void {
      session.listeners.add(listener);
      return (): void => {
        session.listeners.delete(listener);
      };
    },

    preview(request: NukeRequest, canModerate: (message: ChatMessage) => boolean = options.canModerate): NukePreview {
      try {
        const matcher = compileNukeMatcher(request.pattern);
        const scan = history.scan(request, matcher, canModerate);
        return {
          request,
          userCount: scan.uniqueUserCount,
          messageCount: scan.matchedMessages,
          protectedCount: scan.protectedCount,
          sampleUsers: scan.sampleUsers,
          error: null,
        };
      } catch (error) {
        return {
          request,
          userCount: 0,
          messageCount: 0,
          protectedCount: 0,
          sampleUsers: [],
          error: error instanceof Error ? error.message : 'Invalid pattern.',
        };
      }
    },

    run(request: NukeRequest): void {
      if (disposed) return;
      if (!options.canRun()) throw new Error('Moderator access is required.');

      const matcher = compileNukeMatcher(request.pattern);
      const scan = history.scan(request, matcher, options.canModerate);

      if (session.watches.size >= MaxConcurrentWatches) {
        throw new Error(`Maximum ${MaxConcurrentWatches} active nukes reached. Use /nuke stop to clear.`);
      }

      const id = session.nextRunId++;
      const now = Date.now();
      const watch: ActiveWatch = {
        id,
        request,
        matcher,
        queue: scan.targets,
        nextIndex: 0,
        seenTargets: new Set(scan.targets.map((m) => (request.action === 'delete' ? m.id : String(m.sender.id)))),
        abortController: new AbortController(),
        notifyQueue: null,
        watchUntil: request.futureSeconds > 0 ? now + request.futureSeconds * 1000 : 0,
        watchTimer: null,
        startedAt: now,
        succeeded: 0,
        failed: 0,
        skipped: 0,
        undoBatch: null,
      };

      log.info(`[Nuke #${id}] Started in #${channel}`, {
        action: request.action,
        timeoutMinutes: request.action === 'timeout' ? request.timeoutMinutes : undefined,
        pattern: request.pattern,
        pastSeconds: request.pastSeconds,
        futureSeconds: request.futureSeconds,
        protectRoles: request.protectRoles,
        reason: request.reason,
        initialTargets: scan.targets.length,
        protectedSkipped: scan.protectedCount,
      });

      if (request.futureSeconds > 0) {
        watch.watchTimer = setTimeout(() => {
          watch.watchUntil = 0;
          watch.notifyQueue?.();
        }, request.futureSeconds * 1000);
      }

      session.watches.set(id, watch);
      notifySession(session);
      executeWatch(watch);
    },

    stop(id: number | null = null): void {
      if (id !== null) {
        const watch = session.watches.get(id);
        if (!watch) throw new Error(`No active nuke #${id}.`);
        log.info(`[Nuke #${id}] Stopped manually in #${channel}`);
        watch.watchUntil = 0;
        watch.abortController.abort();
        watch.notifyQueue?.();
        return;
      }
      if (!session.watches.size && !session.undoing) throw new Error('There are no active nukes running.');
      log.info(`[Nuke] Stopped all active watches in #${channel}`, { count: session.watches.size });
      for (const watch of session.watches.values()) {
        watch.watchUntil = 0;
        watch.abortController.abort();
        watch.notifyQueue?.();
      }
      session.undoAbort?.abort();
    },

    status(): void {
      const snap = session.snapshot;
      if (!snap.watches.length && !snap.undoStack.length) {
        options.notice('No active nukes or undo history in this channel.');
        return;
      }
      const lines = snap.watches.map((watch) => {
        const left =
          watch.watchUntil > Date.now() ? `, ${formatDurationShort((watch.watchUntil - Date.now()) / 1000)} left` : '';
        return `Active #${watch.id}: ${watch.pattern} (${watch.action}, ${watch.succeeded} hit${left})`;
      });
      if (snap.undoStack[0]) {
        lines.push(
          `Undo available: #${snap.undoStack[0].id} (${snap.undoStack[0].count} users from ${snap.undoStack[0].pattern}) — use /undo.`,
        );
      }
      options.notice(lines.join(' · '));
    },

    undo(id: number | null = null): void {
      if (disposed) return;
      if (!options.canRun()) throw new Error('Moderator access is required.');
      if (session.undoing) throw new Error('An undo is already running. Use /nuke stop to cancel.');

      const batch = session.undoStore.findBatch(id);
      if (!batch) throw new Error('There are no confirmed bans or timeouts to undo.');

      const targets = [...batch.restrictions.values()].filter(
        (record) => !record.replaced && !isStaffOrMod(record.message) && options.canModerate(record.message),
      );
      if (!targets.length) throw new Error('There are no remaining restrictions from that nuke to undo.');

      session.undoing = true;
      const controller = new AbortController();
      session.undoAbort = controller;
      notifySession(session);

      const undoRequest: NukeRequest = {
        action: batch.action,
        timeoutMinutes: 10,
        pattern: batch.pattern,
        pastSeconds: 0,
        futureSeconds: 0,
        reason: '',
        protectRoles: 'mods',
      };

      const runUndo = async (): Promise<void> => {
        log.info(`[Nuke #${batch.id}] Undo started in #${channel}`, {
          pattern: batch.pattern,
          targets: targets.length,
        });
        let succeeded = 0;
        let failed = 0;
        try {
          for (const record of targets) {
            if (controller.signal.aborted || !options.canRun()) break;
            if (!(await session.limiter.acquire(controller.signal)) || controller.signal.aborted) break;
            try {
              await unbanUser(channel, record.message.sender.id, record.message.sender.username, controller.signal);
              batch.restrictions.delete(record.message.sender.id);
              succeeded += 1;
              options.onAction(record.message, null, undoRequest, `zenx-nuke-undo-${Date.now()}-${record.message.id}`);
              persistModeration(record.message, null).catch(() => undefined);
            } catch (error) {
              failed += 1;
              log.info(`[Nuke #${batch.id}] Undo skipped ${record.message.sender.username}`, {
                detail: error instanceof Error ? error.message : 'Kick rejected unban.',
              });
            }
          }
        } finally {
          session.undoStore.pruneEmpty(batch);
          session.undoing = false;
          session.undoAbort = null;
          notifySession(session);
          log.info(`[Nuke #${batch.id}] Undo finished in #${channel}`, { succeeded, failed });
          if (!disposed) {
            options.notice(
              `Removed timeout/ban on ${formatLocaleNumber(succeeded)} ${succeeded === 1 ? 'user' : 'users'}.`,
            );
          }
        }
      };

      runUndo();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribeMessages();
      unsubscribeModeration();
      clearInterval(historyTimer);
      history.clear();
      session.attachedHosts -= 1;
      if (session.attachedHosts <= 0) {
        for (const watch of session.watches.values()) {
          watch.watchUntil = 0;
          watch.abortController.abort();
          watch.notifyQueue?.();
        }
        session.undoAbort?.abort();
        sessions.delete(channel);
      }
    },
  };
}

export type NukeEngine = ReturnType<typeof createNukeEngine>;

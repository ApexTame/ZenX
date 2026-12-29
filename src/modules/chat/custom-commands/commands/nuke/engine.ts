import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { formatLocaleNumber } from '~/common/locale';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { HttpError } from '~/lib/http';
import { banUser, deleteMessage, subscribeLocalRestrictions, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { log } from '~/lib/logger';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import { NukeHistoryStore } from './historyStore';
import { compileNukeMatcher, isProtectedChatter, isStaffOrMod } from './matcher';
import { NukeRateLimiter } from './rateLimiter';
import { formatDurationShort, formatTimeoutShort } from './settings';
import type { NukeActionDetail, NukePreview, NukeRequest, NukeSnapshot, NukeWatchSnapshot } from './types';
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

interface NukeHost {
  options: NukeEngineOptions;
  history: NukeHistoryStore;
}

interface ChannelSession {
  hosts: Set<NukeHost>;
  nextRunId: number;
  watches: Map<number, ActiveWatch>;
  undoStore: NukeUndoStore;
  undoing: boolean;
  undoAbort: AbortController | null;
  limiter: NukeRateLimiter;
  backoffTimer: ReturnType<typeof setTimeout> | null;
  listeners: Set<() => void>;
  snapshot: NukeSnapshot;
}

export interface NukeEngineOptions {
  channel: string;
  chatroomId: number;
  operatorId: number;
  timeline: ChatTimeline;
  canRun: () => boolean;
  canModerate: (message: ChatMessage) => boolean;
  moderator: () => string;
  notice: (message: string) => void;
  onAction: (
    message: ChatMessage,
    state: ChatModerationState | null,
    detail: NukeActionDetail,
    id: string,
    dispatchedAt: number,
  ) => void;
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
      pending: Math.max(0, watch.queue.length - watch.nextIndex),
      rateLimited: session.limiter.isBackingOff,
    });
  }

  return { watches, undoStack: session.undoStore.getSummaries(), undoing: session.undoing };
}

function getOrCreateSession(key: string): ChannelSession {
  const existing = sessions.get(key);
  if (existing) return existing;

  const session: ChannelSession = {
    hosts: new Set(),
    nextRunId: 1,
    watches: new Map(),
    undoStore: new NukeUndoStore(),
    undoing: false,
    undoAbort: null,
    limiter: new NukeRateLimiter(),
    backoffTimer: null,
    listeners: new Set(),
    snapshot: { watches: [], undoStack: [], undoing: false },
  };
  sessions.set(key, session);
  return session;
}

function notifySession(session: ChannelSession): void {
  session.snapshot = buildSnapshot(session);
  session.listeners.forEach((listener) => listener());
}

function stopWatch(watch: ActiveWatch): void {
  watch.watchUntil = 0;
  watch.abortController.abort();
  watch.notifyQueue?.();
}

function formatCompletionNotice(watch: ActiveWatch, undoStack: NukeSnapshot['undoStack']): string {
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

  if (undoStack.some((batch) => batch.id === watch.id)) {
    return `${summary} Undo with /undo #${watch.id}.`;
  }
  return summary;
}

export function createNukeEngine(options: NukeEngineOptions) {
  const channel = options.channel.toLowerCase();
  const sessionKey = `${options.operatorId}:${channel}`;
  const session = getOrCreateSession(sessionKey);
  const history = new NukeHistoryStore();
  const host = { options, history };
  session.hosts.add(host);
  let disposed = false;

  // Work belongs to the operator. If its original host closes, use another live host for that same operator.
  const activeHost = (): NukeHost | undefined => {
    if (!disposed) return options.canRun() ? host : undefined;
    for (const other of session.hosts) {
      if (other.options.canRun()) return other;
    }
  };

  const confirmAction: NukeEngineOptions['onAction'] = (message, state, detail, id, dispatchedAt) => {
    const owner = activeHost();
    if (!owner) return;
    try {
      owner.options.onAction(message, state, detail, id, dispatchedAt);
    } catch (error) {
      log.warn(`[Nuke] Local chat update failed in #${channel}`, error);
    }
    const write =
      state === null
        ? clearModeratedUser(channel, message.sender.username)
        : state === 'deleted'
          ? hideModeratedMessage(channel, message.id)
          : hideModeratedUser(channel, message.sender.username);
    write.catch((error) => log.warn(`[Nuke] Failed to persist local ${state ?? 'undo'} in #${channel}`, error));
  };

  const canTargetMessage = (message: ChatMessage, request: NukeRequest, owner: NukeHost): boolean =>
    !message.moderationState &&
    !isProtectedChatter(message, request.protectRoles) &&
    owner.options.canModerate(message);

  function receiveMessages(messages: ChatMessage[]): void {
    if (disposed) return;
    const now = Date.now();
    history.archive(messages, now);
    if (!session.watches.size || !options.canRun()) return;

    let enqueuedAny = false;
    for (const watch of session.watches.values()) {
      if (watch.watchUntil <= now || watch.abortController.signal.aborted) continue;
      const startedFloor = Math.floor(watch.startedAt / 1000) * 1000;
      const newlyQueued: string[] = [];

      for (const message of messages) {
        const timestamp = Date.parse(message.createdAt);
        if (!Number.isFinite(timestamp) || timestamp < startedFloor || timestamp > now + 5000) continue;
        if (!watch.matcher(message)) continue;
        const key = watch.request.action === 'delete' ? message.id : String(message.sender.id);
        if (watch.seenTargets.has(key) || !canTargetMessage(message, watch.request, host)) continue;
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

  async function applyWithRetry(
    controller: AbortController,
    dispatch: (signal: AbortSignal, dispatchedAt: number) => Promise<void> | null,
  ): Promise<number | null> {
    const { signal } = controller;
    for (let attempt = 0; attempt <= MaxRetriesOn429; attempt += 1) {
      const acquired = await session.limiter.acquire(signal);
      if (!acquired || signal.aborted) return null;
      if (!activeHost()) {
        controller.abort();
        return null;
      }

      const perRequest = new AbortController();
      const abort = (): void => perRequest.abort();
      signal.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, RequestTimeoutMs);

      try {
        const dispatchedAt = Date.now();
        const result = dispatch(perRequest.signal, dispatchedAt);
        if (!result) return null;
        await result;
        if (perRequest.signal.aborted || !activeHost()) return null;
        session.limiter.recordSuccess();
        return dispatchedAt;
      } catch (error) {
        if (!perRequest.signal.aborted && error instanceof DOMException && error.name === 'AbortError') return null;
        if (signal.aborted || !(error instanceof HttpError)) throw error;
        if (error.status === 401 || error.status === 403) controller.abort();
        if (error.status === 429) {
          const delayMs = session.limiter.recordRateLimit(error.retryAfterMs);
          // A final 429 can leave a watch idle with no further dispatch to refresh its status.
          if (session.backoffTimer !== null) clearTimeout(session.backoffTimer);
          session.backoffTimer = setTimeout(() => {
            session.backoffTimer = null;
            if (session.watches.size) notifySession(session);
          }, delayMs);
          log.info(`[Nuke] Rate limited (429) in #${channel}; backing off ${delayMs}ms`, {
            attempt: attempt + 1,
          });
          notifySession(session);
          if (attempt < MaxRetriesOn429) continue;
        }
        throw error;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      }
    }
    return null;
  }

  async function processTarget(watch: ActiveWatch, message: ChatMessage): Promise<boolean> {
    const { request } = watch;
    const { id, username } = message.sender;
    const eligible = (): boolean => {
      const owner = activeHost();
      if (!owner) return false;
      let current = owner.history.get(message.id);
      // Another host in this channel can supply a live match before it reaches this timeline.
      if (!current) {
        for (const other of session.hosts) {
          current = other.history.get(message.id);
          if (current) break;
        }
      }
      return (
        !!current &&
        current.sender.id === id &&
        canTargetMessage(current, request, owner) &&
        (current.content === message.content || watch.matcher(current))
      );
    };
    if (!eligible()) {
      watch.skipped += 1;
      if (watch.watchUntil > 0 && watch.nextIndex === watch.queue.length) notifySession(session);
      return true;
    }

    const restriction: UndoRestriction | null =
      request.action === 'delete'
        ? null
        : {
            message,
            state: request.action === 'ban' ? 'banned' : 'timedout',
            duration: request.timeoutMinutes * 60,
            dispatchedAt: null,
            echo: null,
            replaced: false,
          };
    if (restriction) session.undoStore.pending.add(restriction);

    try {
      const canDispatch = (): boolean => !restriction?.replaced && eligible();
      const dispatchedAt = await applyWithRetry(watch.abortController, (signal, now) => {
        if (!canDispatch()) return null;
        if (!restriction) return deleteMessage(options.chatroomId, message.id, signal, canDispatch);
        restriction.dispatchedAt = now;
        if (request.action === 'ban') return banUser(channel, id, username, signal, request.reason, canDispatch);
        return timeoutUser(channel, id, username, request.timeoutMinutes, signal, request.reason, canDispatch);
      });
      if (dispatchedAt === null || restriction?.replaced || !activeHost()) {
        watch.skipped += 1;
        if (watch.watchUntil > 0) notifySession(session);
        return !watch.abortController.signal.aborted;
      }
      watch.succeeded += 1;

      if (restriction && request.action !== 'delete') {
        watch.undoBatch ??= {
          id: watch.id,
          pattern: request.pattern,
          action: request.action,
          restrictions: new Map(),
        };
        session.undoStore.recordRestriction(watch.undoBatch, id, restriction);
      }

      const actionId = restriction ? `zenx-nuke-${watch.id}-${watch.startedAt}-${message.id}` : `deleted-${message.id}`;
      confirmAction(message, restriction?.state ?? 'deleted', request, actionId, dispatchedAt);
      notifySession(session);
      return true;
    } catch (error) {
      watch.failed += 1;
      const detail = error instanceof Error ? error.message : 'Kick rejected the action.';
      log.info(`[Nuke #${watch.id}] Skipped target ${message.sender.username} (${watch.request.action})`, { detail });
      if (watch.abortController.signal.aborted) return false;
      notifySession(session);
      return true;
    } finally {
      if (restriction) session.undoStore.pending.delete(restriction);
    }
  }

  async function executeWatch(watch: ActiveWatch): Promise<void> {
    const signal = watch.abortController.signal;
    const worker = async (): Promise<void> => {
      while (!signal.aborted) {
        if (!activeHost()) {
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
      activeHost()?.options.notice(formatCompletionNotice(watch, session.snapshot.undoStack));
    }
  }

  const unsubscribeMessages = options.timeline.subscribeMessages(receiveMessages);
  const unsubscribeModeration = options.timeline.subscribeModeration(receiveModeration);
  const unsubscribeMessageModeration = options.timeline.subscribeMessageModeration((message, state) => {
    if (state === 'deleted') history.applyModeration({ kind: 'deleted', messageId: message.id });
  });
  const unsubscribeRestrictions = subscribeLocalRestrictions((slug, userId) => {
    if (slug === channel && session.undoStore.invalidate(userId)) notifySession(session);
  });
  const historyTimer = setInterval(() => {
    const now = Date.now();
    history.prune(now);
    if (session.undoStore.prune(now)) notifySession(session);
  }, 30_000);

  return {
    getSnapshot: (): NukeSnapshot => session.snapshot,

    subscribe(listener: () => void): () => void {
      session.listeners.add(listener);
      return (): void => {
        session.listeners.delete(listener);
      };
    },

    preview(
      request: NukeRequest,
      canModerate: (message: ChatMessage) => boolean = options.canModerate,
    ): NukePreview | null {
      try {
        return history.preview(request, compileNukeMatcher(request.pattern), canModerate);
      } catch {
        return null;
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
          if (watch.notifyQueue) watch.notifyQueue();
          else notifySession(session);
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
        stopWatch(watch);
        return;
      }
      if (!session.watches.size && !session.undoing) throw new Error('There are no active nukes running.');
      log.info(`[Nuke] Stopped all active watches in #${channel}`, { count: session.watches.size });
      session.watches.forEach(stopWatch);
      session.undoAbort?.abort();
    },

    cancelUndo(): void {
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

      const canUndo = (record: UndoRestriction): boolean => {
        const owner = activeHost();
        if (!owner || !session.undoStore.canUndo(record)) return false;
        const current = owner.history.get(record.message.id) ?? record.message;
        if (current.sender.id !== record.message.sender.id || current.moderationActive === false) return false;
        if (
          current.moderationState &&
          current.moderationState !== 'deleted' &&
          current.moderationState !== record.state
        )
          return false;
        return !isStaffOrMod(current) && owner.options.canModerate(current);
      };
      const targets = [...batch.restrictions.values()].filter(canUndo);
      if (!targets.length) throw new Error('There are no remaining restrictions from that nuke to undo.');

      session.undoing = true;
      const controller = new AbortController();
      session.undoAbort = controller;
      notifySession(session);

      const runUndo = async (): Promise<void> => {
        log.info(`[Nuke #${batch.id}] Undo started in #${channel}`, {
          pattern: batch.pattern,
          targets: targets.length,
        });
        let succeeded = 0;
        let failed = 0;
        try {
          for (const record of targets) {
            if (controller.signal.aborted || !activeHost() || session.undoStore.findBatch(batch.id) !== batch) break;
            if (record.replaced) continue;
            const { id, username } = record.message.sender;
            try {
              // Kick removes the current restriction. Check ownership on retries, fallback and confirmation.
              const canDispatch = (): boolean =>
                session.undoStore.findBatch(batch.id) === batch &&
                batch.restrictions.get(id) === record &&
                canUndo(record);
              const dispatchedAt = await applyWithRetry(controller, (signal) =>
                canDispatch() ? unbanUser(channel, id, username, signal, canDispatch) : null,
              );
              if (dispatchedAt === null) continue;
              if (record.replaced || batch.restrictions.get(id) !== record) {
                // A live reversal may have already applied our successful undo before the HTTP response.
                if (record.ownReversalAt !== undefined && record.ownReversalAt >= dispatchedAt) succeeded += 1;
                continue;
              }
              session.undoStore.confirmUndo(batch, record, dispatchedAt);
              succeeded += 1;
              confirmAction(
                record.message,
                null,
                { action: batch.action, timeoutMinutes: record.duration / 60 },
                `zenx-nuke-undo-${batch.id}-${dispatchedAt}-${record.message.id}`,
                dispatchedAt,
              );
            } catch (error) {
              failed += 1;
              log.info(`[Nuke #${batch.id}] Undo skipped ${record.message.sender.username}`, {
                detail: error instanceof Error ? error.message : 'Kick rejected unban.',
              });
              if (error instanceof HttpError && error.status === 429) break;
            }
          }
        } finally {
          session.undoStore.pruneEmpty(batch);
          session.undoing = false;
          session.undoAbort = null;
          notifySession(session);
          log.info(`[Nuke #${batch.id}] Undo finished in #${channel}`, { succeeded, failed });
          activeHost()?.options.notice(
            `Removed timeout/ban on ${formatLocaleNumber(succeeded)} ${succeeded === 1 ? 'user' : 'users'}.`,
          );
        }
      };

      runUndo();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribeMessages();
      unsubscribeModeration();
      unsubscribeMessageModeration();
      unsubscribeRestrictions();
      clearInterval(historyTimer);
      history.dispose();
      session.hosts.delete(host);
      if (!session.hosts.size) {
        session.watches.forEach(stopWatch);
        session.undoAbort?.abort();
        if (session.backoffTimer !== null) clearTimeout(session.backoffTimer);
        sessions.delete(sessionKey);
      }
    },
  };
}

export type NukeEngine = ReturnType<typeof createNukeEngine>;

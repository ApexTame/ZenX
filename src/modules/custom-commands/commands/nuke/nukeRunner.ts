import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { banUser, deleteMessage, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import {
  createNukeMatcher,
  isNukeProtectedMessage,
  selectNukeMessages,
  type NukeArguments,
} from '~/modules/custom-commands/commands/nuke/nukeMatching';
import type { ChatMessage, ChatModerationState } from '~/types/chat';

export interface NukeSnapshot {
  operation: 'nuke' | 'undo';
  phase: 'idle' | 'running' | 'watching' | 'complete' | 'cancelled' | 'failed';
  total: number;
  succeeded: number;
  failed: number;
  pending: number;
  watchUntil: number | null;
  error: string | null;
  undoable: number;
}

export interface NukeRunnerOptions {
  channelSlug: string;
  chatroomId: number | null;
  canModerate: (message: ChatMessage) => boolean;
  canUndo?: (message: ChatMessage, restriction: NukeRestriction) => boolean;
  onModerated: (message: ChatMessage, state: ChatModerationState | null) => void;
  onUpdate: (snapshot: NukeSnapshot) => void;
}

type SubscribeMessages = (listener: (messages: ChatMessage[]) => void) => () => void;

export interface NukeRestriction {
  message: ChatMessage;
  state: 'banned' | 'timedout';
  appliedAt: number;
}

interface NukeUndoRecord {
  args: NukeArguments;
  users: Map<number, NukeRestriction>;
}

interface NukeRun {
  args: NukeArguments;
  queue: Array<ChatMessage | undefined>;
  head: number;
  undoRecord: NukeUndoRecord;
  keys: Set<string>;
  snapshot: NukeSnapshot;
  stopMessages: (() => void) | null;
  watchTimer: ReturnType<typeof setTimeout> | null;
  queueTimer: ReturnType<typeof setTimeout> | null;
  requestController: AbortController | null;
  nextRequestAt: number;
  stopped: boolean;
}

// Separate chat hosts in one page share channel ownership without sharing UI.
const activeChannels = new Map<string, NukeRun>();
const channelUndoRecords = new Map<string, NukeUndoRecord>();
const channelOwners = new Map<string, number>();
const channelRequestDeadlines = new Map<string, number>();
const REQUEST_SPACING_MS = 300;
const REQUEST_TIMEOUT_MS = 15_000;

export function createNukeRunner(options: NukeRunnerOptions) {
  const channelKey = options.channelSlug.toLowerCase();
  let current: NukeRun | null = null;
  let disposed = false;
  channelOwners.set(channelKey, (channelOwners.get(channelKey) ?? 0) + 1);

  const pending = (run: NukeRun): number => run.queue.length - run.head;

  const publish = (run: NukeRun): void => {
    if (disposed || current !== run) return;
    run.snapshot.undoable = run.undoRecord.users.size;
    options.onUpdate({ ...run.snapshot });
  };

  const release = (run: NukeRun): void => {
    if (!run.requestController && activeChannels.get(channelKey) === run) activeChannels.delete(channelKey);
  };

  const stopListening = (run: NukeRun): void => {
    try {
      run.stopMessages?.();
    } catch {
      run.snapshot.error = 'Live monitoring could not detach cleanly. Remaining actions stopped.';
    }
    run.stopMessages = null;
    if (run.watchTimer !== null) clearTimeout(run.watchTimer);
    run.watchTimer = null;
    run.snapshot.watchUntil = null;
  };

  const stop = (run: NukeRun, phase: 'cancelled' | 'failed', error: string | null): void => {
    if (run.stopped) return;
    run.stopped = true;
    stopListening(run);
    if (run.queueTimer !== null) clearTimeout(run.queueTimer);
    run.queueTimer = null;
    run.queue = [];
    run.head = 0;
    run.keys.clear();
    run.snapshot = { ...run.snapshot, phase, pending: 0, error };
    run.requestController?.abort();
    release(run);
    publish(run);
  };

  const eligible = (message: ChatMessage): boolean =>
    !message.moderationState && !isNukeProtectedMessage(message) && options.canModerate(message);

  const eligibleUndo = (message: ChatMessage, record: NukeUndoRecord): boolean => {
    const restriction = record.users.get(message.sender.id);
    if (!restriction || isNukeProtectedMessage(message)) return false;
    return options.canUndo?.(message, restriction) ?? options.canModerate(message);
  };

  const finishIfDrained = (run: NukeRun): void => {
    if (run.stopped || run.requestController || pending(run)) return;
    if (run.snapshot.watchUntil !== null) {
      run.snapshot.phase = 'watching';
    } else {
      run.stopped = true;
      run.queue = [];
      run.head = 0;
      run.keys.clear();
      run.snapshot.phase = 'complete';
      release(run);
    }
    publish(run);
  };

  const pump = async (run: NukeRun): Promise<void> => {
    run.queueTimer = null;
    if (run.stopped || run.requestController) return;
    const delay = run.nextRequestAt - Date.now();
    if (pending(run) && delay > 0) {
      run.queueTimer = setTimeout(() => void pump(run), delay);
      return;
    }
    const message = run.queue[run.head];
    if (message) run.queue[run.head++] = undefined;
    if (!message) {
      finishIfDrained(run);
      return;
    }
    if (!(run.snapshot.operation === 'undo' ? eligibleUndo(message, run.undoRecord) : eligible(message))) {
      run.snapshot.failed += 1;
      stop(run, 'failed', 'A target is no longer eligible or moderation access changed. Remaining actions stopped.');
      return;
    }

    const controller = new AbortController();
    run.requestController = controller;
    run.snapshot.phase = 'running';
    publish(run);
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);
    try {
      if (run.snapshot.operation === 'undo') {
        await unbanUser(options.channelSlug, message.sender.id, message.sender.username, controller.signal);
      } else if (run.args.action === 'delete') {
        if (!options.chatroomId) throw new Error('The channel chatroom is unavailable.');
        await deleteMessage(options.chatroomId, message.id, controller.signal);
      } else if (run.args.action === 'ban') {
        await banUser(options.channelSlug, message.sender.id, message.sender.username, controller.signal);
      } else {
        await timeoutUser(
          options.channelSlug,
          message.sender.id,
          message.sender.username,
          run.args.timeoutMinutes,
          controller.signal,
        );
      }
      if (!run.stopped && !controller.signal.aborted) {
        run.snapshot.succeeded += 1;
        const state =
          run.snapshot.operation === 'undo'
            ? null
            : run.args.action === 'delete'
              ? 'deleted'
              : run.args.action === 'ban'
                ? 'banned'
                : 'timedout';
        if (state === null) {
          run.undoRecord.users.delete(message.sender.id);
        } else if (state !== 'deleted') {
          const restricted: ChatMessage = { ...message, moderationState: state, moderationActive: true };
          run.undoRecord.users.set(message.sender.id, { message: restricted, state, appliedAt: Date.now() });
        }
        try {
          options.onModerated(message, state);
        } catch {
          run.snapshot.error = 'Kick confirmed the action, but the local chat view could not update.';
        }
        const save =
          state === null
            ? clearModeratedUser(options.channelSlug, message.sender.username)
            : run.args.action === 'delete'
              ? hideModeratedMessage(options.channelSlug, message.id)
              : hideModeratedUser(options.channelSlug, message.sender.username);
        void save.catch(() => undefined);
      }
    } catch (error) {
      if (!run.stopped) {
        run.snapshot.failed += 1;
        const detail = error instanceof Error ? error.message : 'Kick rejected a moderation action.';
        if (timedOut) {
          stop(run, 'failed', 'Kick did not confirm the action in time. Check its result before trying again.');
        } else if (/\((?:401|403|429)\)/u.test(detail)) {
          stop(
            run,
            'failed',
            /\(429\)/u.test(detail)
              ? 'Kick rate limited moderation. Remaining actions stopped; wait before trying again.'
              : 'Kick denied moderation access. Remaining actions stopped.',
          );
        } else {
          run.snapshot.error = 'One or more actions failed. Failed actions were not retried.';
        }
      }
    } finally {
      clearTimeout(timeout);
      run.requestController = null;
      run.nextRequestAt = Date.now() + REQUEST_SPACING_MS;
      if (channelOwners.has(channelKey)) channelRequestDeadlines.set(channelKey, run.nextRequestAt);
      run.snapshot.pending = pending(run);
      if (run.stopped) {
        release(run);
      } else if (pending(run)) {
        run.queueTimer = setTimeout(() => void pump(run), REQUEST_SPACING_MS);
      } else {
        finishIfDrained(run);
      }
      publish(run);
    }
  };

  const enqueue = (run: NukeRun, messages: ChatMessage[]): void => {
    for (const message of messages) {
      const key = run.args.action === 'delete' ? message.id : String(message.sender.id);
      if (run.keys.has(key) || !eligible(message)) continue;
      run.keys.add(key);
      run.queue.push(message);
      run.snapshot.total += 1;
    }
    run.snapshot.pending = pending(run) + (run.requestController ? 1 : 0);
  };

  return {
    run(args: NukeArguments, messages: ChatMessage[], subscribeMessages?: SubscribeMessages): void {
      if (disposed) return;
      if (!channelKey || (args.action === 'delete' && !options.chatroomId))
        throw new Error('The channel chatroom is unavailable.');
      if (activeChannels.has(channelKey)) throw new Error('A nuke is already active in this channel. Cancel it first.');
      if (args.watchSeconds > 0 && !subscribeMessages) throw new Error('Live message monitoring is unavailable.');

      const startedAt = Date.now();
      // Kick message timestamps have second precision, unlike the local start time.
      const firstMessageSecond = Math.floor(startedAt / 1000) * 1000;
      const selected = selectNukeMessages(messages, args, startedAt, eligible);
      const matcher = createNukeMatcher(args);
      const undoRecord: NukeUndoRecord = { args, users: new Map() };
      const run: NukeRun = {
        args,
        queue: [],
        head: 0,
        undoRecord,
        keys: new Set(),
        snapshot: {
          operation: 'nuke',
          phase: 'running',
          total: 0,
          succeeded: 0,
          failed: 0,
          pending: 0,
          watchUntil: args.watchSeconds > 0 ? startedAt + args.watchSeconds * 1000 : null,
          error: null,
          undoable: 0,
        },
        stopMessages: null,
        watchTimer: null,
        queueTimer: null,
        requestController: null,
        nextRequestAt: channelRequestDeadlines.get(channelKey) ?? 0,
        stopped: false,
      };
      current = run;
      activeChannels.set(channelKey, run);
      channelUndoRecords.set(channelKey, undoRecord);
      enqueue(run, selected);
      if (subscribeMessages && run.snapshot.watchUntil !== null) {
        let initialEmission = true;
        run.stopMessages = subscribeMessages((next) => {
          // ChatTimeline synchronously emits its current feed when subscribing.
          if (initialEmission) {
            initialEmission = false;
            return;
          }
          if (run.stopped || run.snapshot.watchUntil === null || Date.now() >= run.snapshot.watchUntil) return;
          const now = Date.now();
          enqueue(
            run,
            next.filter((message) => {
              const timestamp = Date.parse(message.createdAt);
              return (
                Number.isFinite(timestamp) && timestamp >= firstMessageSecond && timestamp <= now && matcher(message)
              );
            }),
          );
          if (!run.requestController && run.queueTimer === null && pending(run)) void pump(run);
          publish(run);
        });
        run.watchTimer = setTimeout(() => {
          stopListening(run);
          finishIfDrained(run);
        }, args.watchSeconds * 1000);
      }
      publish(run);
      if (!run.requestController && run.queueTimer === null) void pump(run);
    },
    undo(): void {
      if (disposed) return;
      if (activeChannels.has(channelKey))
        throw new Error('A moderation run is already active in this channel. Use /nuke cancel first.');
      const undoRecord = channelUndoRecords.get(channelKey);
      if (!undoRecord?.users.size)
        throw new Error(
          'There are no confirmed bans or timeouts from the last nuke to undo. Deleted messages cannot be restored.',
        );
      const messages = [...undoRecord.users.values()]
        .map(({ message }) => message)
        .filter((message) => eligibleUndo(message, undoRecord));
      if (!messages.length)
        throw new Error('None of the recorded users can safely be unbanned with your current moderation access.');
      const run: NukeRun = {
        args: undoRecord.args,
        undoRecord,
        queue: messages,
        head: 0,
        keys: new Set(),
        snapshot: {
          operation: 'undo',
          phase: 'running',
          total: messages.length,
          succeeded: 0,
          failed: 0,
          pending: messages.length,
          watchUntil: null,
          error: null,
          undoable: undoRecord.users.size,
        },
        stopMessages: null,
        watchTimer: null,
        queueTimer: null,
        requestController: null,
        nextRequestAt: channelRequestDeadlines.get(channelKey) ?? 0,
        stopped: false,
      };
      current = run;
      activeChannels.set(channelKey, run);
      publish(run);
      void pump(run);
    },
    cancel(): void {
      if (current && !current.stopped) stop(current, 'cancelled', null);
    },
    forgetUndo(username: string): void {
      if (disposed) return;
      const record = channelUndoRecords.get(channelKey);
      if (!record) return;
      const name = username.toLocaleLowerCase();
      for (const [userId, restriction] of record.users) {
        if (restriction.message.sender.username.toLocaleLowerCase() === name) record.users.delete(userId);
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (current && !current.stopped) stop(current, 'cancelled', null);
      const owners = (channelOwners.get(channelKey) ?? 1) - 1;
      if (owners > 0) channelOwners.set(channelKey, owners);
      else {
        channelOwners.delete(channelKey);
        channelUndoRecords.delete(channelKey);
        channelRequestDeadlines.delete(channelKey);
      }
    },
  };
}

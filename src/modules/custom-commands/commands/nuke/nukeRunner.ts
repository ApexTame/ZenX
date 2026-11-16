import { hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { banUser, deleteMessage, timeoutUser } from '~/lib/Kick/moderation';
import {
  createNukeMatcher,
  isNukeProtectedMessage,
  selectNukeMessages,
  type NukeArguments,
} from '~/modules/custom-commands/commands/nuke/nukeMatching';
import type { ChatMessage, ChatModerationState } from '~/types/chat';

export interface NukeSnapshot {
  phase: 'idle' | 'running' | 'watching' | 'complete' | 'cancelled' | 'failed';
  total: number;
  succeeded: number;
  failed: number;
  pending: number;
  watchUntil: number | null;
  error: string | null;
}

export interface NukeRunnerOptions {
  channelSlug: string;
  chatroomId: number | null;
  canModerate: (message: ChatMessage) => boolean;
  onModerated: (message: ChatMessage, state: ChatModerationState) => void;
  onUpdate: (snapshot: NukeSnapshot) => void;
}

type SubscribeMessages = (listener: (messages: ChatMessage[]) => void) => () => void;

interface NukeRun {
  args: NukeArguments;
  queue: ChatMessage[];
  keys: Set<string>;
  snapshot: NukeSnapshot;
  startedAt: number;
  stopMessages: (() => void) | null;
  watchTimer: ReturnType<typeof setTimeout> | null;
  queueTimer: ReturnType<typeof setTimeout> | null;
  requestController: AbortController | null;
  nextRequestAt: number;
  stopped: boolean;
}

// Separate chat hosts in one page share channel ownership without sharing UI.
const activeChannels = new Map<string, NukeRun>();
const MAX_TARGETS = 5_000;
const REQUEST_SPACING_MS = 300;
const REQUEST_TIMEOUT_MS = 15_000;

export function createNukeRunner(options: NukeRunnerOptions) {
  const channelKey = options.channelSlug.toLowerCase();
  let current: NukeRun | null = null;
  let disposed = false;

  const publish = (run: NukeRun): void => {
    if (disposed || current !== run) return;
    options.onUpdate({ ...run.snapshot });
  };

  const release = (run: NukeRun): void => {
    if (!run.requestController && activeChannels.get(channelKey) === run) activeChannels.delete(channelKey);
  };

  const stopListening = (run: NukeRun): void => {
    run.stopMessages?.();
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
    run.snapshot = { ...run.snapshot, phase, pending: 0, error };
    run.requestController?.abort();
    release(run);
    publish(run);
  };

  const eligible = (message: ChatMessage): boolean =>
    !message.moderationState && !isNukeProtectedMessage(message) && options.canModerate(message);

  const finishIfDrained = (run: NukeRun): void => {
    if (run.stopped || run.requestController || run.queue.length) return;
    if (run.snapshot.watchUntil !== null) {
      run.snapshot.phase = 'watching';
    } else {
      run.stopped = true;
      run.snapshot.phase = 'complete';
      release(run);
    }
    publish(run);
  };

  const pump = async (run: NukeRun): Promise<void> => {
    run.queueTimer = null;
    if (run.stopped || run.requestController) return;
    const delay = run.nextRequestAt - Date.now();
    if (run.queue.length && delay > 0) {
      run.queueTimer = setTimeout(() => void pump(run), delay);
      return;
    }
    const message = run.queue.shift();
    if (!message) {
      finishIfDrained(run);
      return;
    }
    if (!eligible(message)) {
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
      if (run.args.action === 'delete') {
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
        const state = run.args.action === 'delete' ? 'deleted' : run.args.action === 'ban' ? 'banned' : 'timedout';
        try {
          options.onModerated(message, state);
        } catch {
          run.snapshot.error = 'Kick confirmed the action, but the local chat view could not update.';
        }
        const save =
          run.args.action === 'delete'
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
      run.snapshot.pending = run.queue.length;
      if (run.stopped) {
        release(run);
      } else if (run.queue.length) {
        run.queueTimer = setTimeout(() => void pump(run), REQUEST_SPACING_MS);
      } else {
        finishIfDrained(run);
      }
      publish(run);
    }
  };

  const enqueue = (run: NukeRun, messages: ChatMessage[]): void => {
    for (const message of messages) {
      if (run.keys.size >= MAX_TARGETS) break;
      const key = run.args.action === 'delete' ? message.id : String(message.sender.id);
      if (run.keys.has(key) || !eligible(message)) continue;
      run.keys.add(key);
      run.queue.push(message);
      run.snapshot.total += 1;
    }
    run.snapshot.pending = run.queue.length + (run.requestController ? 1 : 0);
  };

  return {
    run(args: NukeArguments, messages: ChatMessage[], subscribeMessages?: SubscribeMessages): void {
      if (disposed) return;
      if (!channelKey || (args.action === 'delete' && !options.chatroomId))
        throw new Error('The channel chatroom is unavailable.');
      if (activeChannels.has(channelKey)) throw new Error('A nuke is already active in this channel. Cancel it first.');
      if (args.watchSeconds > 0 && !subscribeMessages) throw new Error('Live message monitoring is unavailable.');

      const startedAt = Date.now();
      const selected = selectNukeMessages(messages, args, startedAt, eligible);
      const matcher = createNukeMatcher(args);
      const run: NukeRun = {
        args,
        queue: [],
        keys: new Set(),
        snapshot: {
          phase: 'running',
          total: 0,
          succeeded: 0,
          failed: 0,
          pending: 0,
          watchUntil: args.watchSeconds > 0 ? startedAt + args.watchSeconds * 1000 : null,
          error: null,
        },
        startedAt,
        stopMessages: null,
        watchTimer: null,
        queueTimer: null,
        requestController: null,
        nextRequestAt: 0,
        stopped: false,
      };
      current = run;
      activeChannels.set(channelKey, run);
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
              return Number.isFinite(timestamp) && timestamp >= run.startedAt && timestamp <= now && matcher(message);
            }),
          );
          if (!run.requestController && run.queueTimer === null && run.queue.length) void pump(run);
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
    cancel(): void {
      if (current && !current.stopped) stop(current, 'cancelled', null);
    },
    dispose(): void {
      disposed = true;
      if (current && !current.stopped) stop(current, 'cancelled', null);
    },
  };
}

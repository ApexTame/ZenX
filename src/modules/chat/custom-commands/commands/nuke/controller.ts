import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import { banUser, deleteMessage, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import { compileChatRegex, normalizeChatText } from '../../patterns';
import type { NukeRequest } from './parse';

interface UndoRestriction {
  message: ChatMessage;
  state: 'banned' | 'timedout';
  duration: number;
  startedAt: number;
  echo: string | null;
  replaced: boolean;
}

interface NukeRun {
  request: NukeRequest;
  isUndo: boolean;
  replacedUndo: boolean;
  queue: ChatMessage[];
  nextTargetIndex: number;
  seenTargets: Set<string>;
  abortController: AbortController;
  notifyQueueChanged: (() => void) | null;
  watchUntil: number;
  watchExpiryTimer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  succeeded: number;
  failed: number;
  skipped: number;
  error: string;
}

interface ChannelSession {
  attachedHosts: number;
  run: NukeRun | null;
  undoRestrictions: Map<number, UndoRestriction>;
  pendingRestrictions: Map<number, UndoRestriction>;
  nextRequestAt: number;
}

interface NukeControllerOptions {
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
const HISTORY_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;
const REQUEST_GAP_MS = 300;
const PROTECTED_BADGE = /^(?:moderator|mod|broadcaster|staff|admin|super_admin)$/iu;

function protectedUser(message: ChatMessage): boolean {
  const { badges, badges_v2 } = message.sender.identity;
  if (badges.some((badge) => PROTECTED_BADGE.test(badge.type))) return true;
  return badges_v2?.some((badge) => PROTECTED_BADGE.test(badge.badge_type)) ?? false;
}

function messageMatcher(pattern: string): (message: ChatMessage) => boolean {
  if (pattern.startsWith('/')) {
    const regex = compileChatRegex(pattern);
    return (message) => message.content.length <= 2000 && regex.test(message.content);
  }
  const quoted = /^['"]/u.test(pattern) && pattern.at(-1) === pattern[0];
  const literal = quoted ? pattern.slice(1, -1) : pattern;
  const normalized = normalizeChatText(literal);
  if (normalized.length < 3) throw new Error('Enter at least 3 characters after normalization.');
  if (normalized.length > 2000) throw new Error('Phrases can contain at most 2000 characters.');
  return (message) => message.content.length <= 2000 && normalizeChatText(message.content).includes(normalized);
}

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, Math.max(0, milliseconds));
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

export function createNukeController(options: NukeControllerOptions) {
  const channel = options.channel.toLowerCase();
  const channelSession = sessions.get(channel) ?? {
    attachedHosts: 0,
    run: null,
    undoRestrictions: new Map(),
    pendingRestrictions: new Map(),
    nextRequestAt: 0,
  };
  sessions.set(channel, channelSession);
  channelSession.attachedHosts += 1;
  const history = new Map<string, ChatMessage>();
  const messageIdsByUsername = new Map<string, Set<string>>();
  let disposed = false;
  let activeRun: NukeRun | null = null;
  let matchesActivePattern: ((message: ChatMessage) => boolean) | null = null;

  function removeHistoryMessage(id: string): void {
    const message = history.get(id);
    if (!message) return;
    const name = message.sender.username.toLowerCase();
    const ids = messageIdsByUsername.get(name);
    ids?.delete(id);
    if (!ids?.size) messageIdsByUsername.delete(name);
    history.delete(id);
  }

  function pruneHistory(): void {
    const cutoff = Date.now() - HISTORY_MS;
    for (const [id, message] of history) {
      if (Date.parse(message.createdAt) < cutoff) removeHistoryMessage(id);
    }
  }

  function canActOnMessage(message: ChatMessage): boolean {
    const current = history.get(message.id) ?? message;
    return !current.moderationState && !protectedUser(current) && options.canModerate(current);
  }

  function enqueueMatches(run: NukeRun, messages: ChatMessage[]): void {
    for (const message of messages) {
      const key = run.request.action === 'delete' ? message.id : String(message.sender.id);
      if (run.seenTargets.has(key) || !canActOnMessage(message)) continue;
      run.seenTargets.add(key);
      run.queue.push(message);
    }
    run.notifyQueueChanged?.();
  }

  function archiveMessages(messages: ChatMessage[], now: number): void {
    for (const message of messages) {
      const timestamp = Date.parse(message.createdAt);
      if (!message.id || !Number.isFinite(timestamp) || timestamp < now - HISTORY_MS || timestamp > now) continue;

      if (history.has(message.id)) removeHistoryMessage(message.id);
      history.set(message.id, message);

      const username = message.sender.username.toLowerCase();
      const messageIds = messageIdsByUsername.get(username) ?? new Set<string>();
      messageIds.add(message.id);
      messageIdsByUsername.set(username, messageIds);
    }
  }

  function receiveMessages(messages: ChatMessage[]): void {
    if (disposed) return;
    const now = Date.now();
    archiveMessages(messages, now);

    const run = activeRun;
    const match = matchesActivePattern;
    if (!run || channelSession.run !== run || run.watchUntil <= now || !match) return;

    const startedAtSecond = Math.floor(run.startedAt / 1000) * 1000;
    const newMatches = messages.filter((message) => {
      const timestamp = Date.parse(message.createdAt);
      return timestamp >= startedAtSecond && timestamp <= now && match(message);
    });
    enqueueMatches(run, newMatches);
  }

  function updateHistoryModeration(action: Exclude<ChatModerationAction, { kind: 'clear' }>): void {
    const ids =
      action.kind === 'deleted' ? [action.messageId] : (messageIdsByUsername.get(action.username.toLowerCase()) ?? []);
    let state: ChatModerationState | undefined;
    switch (action.kind) {
      case 'deleted':
        state = 'deleted';
        break;
      case 'ban':
        state = 'banned';
        break;
      case 'timeout':
        state = 'timedout';
        break;
    }

    for (const id of ids) {
      const message = history.get(id);
      if (!message || message.moderationState === 'deleted') continue;
      history.set(id, { ...message, moderationState: state, moderationActive: state !== undefined });
    }
  }

  function isOwnModerationEcho(
    action: Exclude<ChatModerationAction, { kind: 'clear' | 'deleted' }>,
    restriction: UndoRestriction,
  ): boolean {
    const moderator = options.moderator().toLowerCase();
    let state: UndoRestriction['state'] | null = null;
    if (action.kind === 'ban') state = 'banned';
    else if (action.kind === 'timeout') state = 'timedout';

    if (state !== restriction.state || !moderator || action.moderator.toLowerCase() !== moderator) return false;
    if ('duration' in action && action.duration !== restriction.duration) return false;
    return (
      action.receivedAt >= restriction.startedAt - 1000 &&
      action.receivedAt <= restriction.startedAt + REQUEST_TIMEOUT_MS
    );
  }

  function updateUndoOwnership(action: Exclude<ChatModerationAction, { kind: 'clear' | 'deleted' }>): void {
    const username = action.username.toLowerCase();
    for (const records of [channelSession.undoRestrictions, channelSession.pendingRestrictions]) {
      for (const [userId, restriction] of records) {
        if (restriction.message.sender.username.toLowerCase() !== username) continue;
        if (restriction.echo === action.id) continue;

        if (isOwnModerationEcho(action, restriction) && !restriction.echo) {
          restriction.echo = action.id;
        } else {
          restriction.replaced = true;
          channelSession.undoRestrictions.delete(userId);
        }
      }
    }
  }

  function receiveModeration(action: ChatModerationAction): void {
    if (action.kind === 'clear') {
      if (!action.prevented) {
        history.clear();
        messageIdsByUsername.clear();
      }
      return;
    }

    updateHistoryModeration(action);
    if (action.kind !== 'deleted' && !action.id.startsWith('zenx-nuke-')) {
      updateUndoOwnership(action);
    }
  }

  function completionMessage(run: NukeRun): string {
    const { action, pattern, minutes } = run.request;
    let summary: string;
    if (run.isUndo) {
      summary = 'Removed bans/timeouts from ' + run.succeeded + ' users.';
    } else if (action === 'delete') {
      summary = 'Deleted ' + run.succeeded + ' messages containing ' + pattern + '.';
    } else if (action === 'ban') {
      summary = 'Banned ' + run.succeeded + ' users matching ' + pattern + '.';
    } else {
      let duration = minutes + 'm';
      if (minutes % 1440 === 0) duration = minutes / 1440 + 'd';
      else if (minutes % 60 === 0) duration = minutes / 60 + 'h';
      summary = 'Timed out ' + run.succeeded + ' users matching ' + pattern + ' for ' + duration + '.';
    }

    const details = [summary];
    const canUndo = !run.isUndo && action !== 'delete' && run.succeeded > 0 && channelSession.undoRestrictions.size > 0;
    if (canUndo) details.push('Undo with /undo.');
    if (run.failed) details.push(run.failed + ' failed.');
    if (run.skipped) details.push(run.skipped + ' skipped.');

    const remaining = run.queue.length - run.nextTargetIndex;
    if (remaining) details.push(remaining + ' not completed.');
    if (run.abortController.signal.aborted) details.push('Cancelled.');
    if (run.error) details.push(run.error);
    return details.join(' ');
  }

  async function sendModerationRequest(run: NukeRun, message: ChatMessage, signal: AbortSignal): Promise<void> {
    const { id, username } = message.sender;
    const { action, minutes, reason } = run.request;
    if (run.isUndo) {
      await unbanUser(channel, id, username, signal);
      return;
    }

    switch (action) {
      case 'delete':
        await deleteMessage(options.chatroomId, message.id, signal);
        break;
      case 'ban':
        await banUser(channel, id, username, signal, reason);
        break;
      case 'timeout':
        await timeoutUser(channel, id, username, minutes, signal, reason);
        break;
    }
  }

  async function persistModeration(message: ChatMessage, state: ChatModerationState | null): Promise<void> {
    if (state === null) {
      await clearModeratedUser(channel, message.sender.username);
    } else if (state === 'deleted') {
      await hideModeratedMessage(channel, message.id);
    } else {
      await hideModeratedUser(channel, message.sender.username);
    }
  }

  function recordSuccess(run: NukeRun, restriction: UndoRestriction): void {
    const { message } = restriction;
    let state: ChatModerationState | null = restriction.state;
    if (run.isUndo) state = null;
    else if (run.request.action === 'delete') state = 'deleted';

    run.succeeded += 1;
    if (run.isUndo) {
      channelSession.undoRestrictions.delete(message.sender.id);
    } else {
      if (!run.replacedUndo) {
        channelSession.undoRestrictions.clear();
        run.replacedUndo = true;
      }
      if (state !== 'deleted' && !restriction.replaced) {
        channelSession.undoRestrictions.set(message.sender.id, restriction);
      }
    }

    try {
      const actionId = 'zenx-nuke-' + run.startedAt + '-' + message.id;
      options.onAction(message, state, run.request, actionId);
    } catch {
      run.error = 'Kick confirmed the action, but the local chat view could not update.';
    }
    void persistModeration(message, state).catch(() => undefined);
  }

  async function processTarget(run: NukeRun, message: ChatMessage): Promise<boolean> {
    const request = new AbortController();
    const abortRequest = (): void => request.abort();
    run.abortController.signal.addEventListener('abort', abortRequest, { once: true });
    const deadline = setTimeout(abortRequest, REQUEST_TIMEOUT_MS);
    const restriction: UndoRestriction = {
      message,
      state: run.request.action === 'ban' ? 'banned' : 'timedout',
      duration: run.request.minutes * 60,
      startedAt: Date.now(),
      echo: null,
      replaced: false,
    };
    if (!run.isUndo && run.request.action !== 'delete') {
      channelSession.pendingRestrictions.set(message.sender.id, restriction);
    }

    try {
      await sendModerationRequest(run, message, request.signal);
      if (request.signal.aborted) throw new Error('The request was not confirmed.');
      recordSuccess(run, restriction);
      return true;
    } catch (error) {
      run.failed += 1;
      const detail = error instanceof Error ? error.message : 'Kick rejected the action.';
      const mustStop = request.signal.aborted || /\((?:401|403|429)\)/u.test(detail);
      if (mustStop) run.error = detail;
      return !mustStop;
    } finally {
      channelSession.pendingRestrictions.delete(message.sender.id);
      clearTimeout(deadline);
      run.abortController.signal.removeEventListener('abort', abortRequest);
      channelSession.nextRequestAt = Date.now() + REQUEST_GAP_MS;
    }
  }

  function canUndoRestriction(message: ChatMessage, restriction: UndoRestriction | undefined): boolean {
    if (!restriction || restriction.replaced || protectedUser(message)) return false;
    return options.canModerate(message);
  }

  async function executeRun(run: NukeRun): Promise<void> {
    try {
      while (!run.abortController.signal.aborted) {
        if (!options.canRun()) {
          run.error = 'Moderator access is unavailable.';
          break;
        }

        const message = run.queue[run.nextTargetIndex];
        if (!message) {
          if (run.watchUntil <= Date.now()) break;
          await new Promise<void>((resolve) => {
            run.notifyQueueChanged = resolve;
          });
          run.notifyQueueChanged = null;
          continue;
        }

        const restriction = channelSession.undoRestrictions.get(message.sender.id);
        const allowed = run.isUndo ? canUndoRestriction(message, restriction) : canActOnMessage(message);
        if (!allowed) {
          run.nextTargetIndex += 1;
          run.skipped += 1;
          if (run.skipped % 128 === 0) await delay(0, run.abortController.signal);
          continue;
        }

        await delay(channelSession.nextRequestAt - Date.now(), run.abortController.signal);
        if (run.abortController.signal.aborted) break;
        if (!options.canRun()) {
          run.error = 'Moderator access is unavailable.';
          break;
        }

        // Pacing gives other moderators time to handle this target.
        if (run.isUndo) {
          if (channelSession.undoRestrictions.get(message.sender.id) !== restriction) continue;
        } else if (!canActOnMessage(message)) {
          continue;
        }

        run.nextTargetIndex += 1;
        const keepRunning = await processTarget(run, message);
        if (!keepRunning) break;
      }
    } finally {
      if (run.watchExpiryTimer) clearTimeout(run.watchExpiryTimer);
      if (channelSession.run === run) channelSession.run = null;
      activeRun = null;
      matchesActivePattern = null;
      if (!disposed) options.notice(completionMessage(run));
      if (!channelSession.attachedHosts) sessions.delete(channel);
    }
  }
  function startRun(request: NukeRequest, targets: ChatMessage[], isUndo: boolean): void {
    if (channelSession.run) throw new Error('A nuke is running. Use /nuke cancel to stop it.');
    if (!options.canRun()) throw new Error('Moderator access is required.');
    const run: NukeRun = {
      request,
      isUndo,
      replacedUndo: false,
      queue: targets,
      nextTargetIndex: 0,
      seenTargets: new Set(
        targets.map((message) => (request.action === 'delete' ? message.id : String(message.sender.id))),
      ),
      abortController: new AbortController(),
      notifyQueueChanged: null,
      watchUntil: isUndo ? 0 : Date.now() + request.future * 1000,
      watchExpiryTimer: null,
      startedAt: Date.now(),
      succeeded: 0,
      failed: 0,
      skipped: 0,
      error: '',
    };
    if (request.future && !isUndo) {
      run.watchExpiryTimer = setTimeout(() => {
        run.watchUntil = 0;
        run.notifyQueueChanged?.();
      }, request.future * 1000);
    }
    channelSession.run = run;
    activeRun = run;
    void executeRun(run);
  }

  const unsubscribeMessages = options.timeline.subscribeMessages(receiveMessages);
  const unsubscribeModeration = options.timeline.subscribeModeration(receiveModeration);
  const historyExpiryTimer = setInterval(pruneHistory, 30000);

  return {
    run(request: NukeRequest): void {
      if (disposed) return;
      const match = messageMatcher(request.pattern);
      pruneHistory();
      const cutoff = Date.now() - request.past * 1000;
      const seenTargets = new Set<string>();
      const targets = [...history.values()].filter((message) => {
        const key = request.action === 'delete' ? message.id : String(message.sender.id);
        if (
          request.past === 0 ||
          seenTargets.has(key) ||
          Date.parse(message.createdAt) < cutoff ||
          !canActOnMessage(message) ||
          !match(message)
        ) {
          return false;
        }
        seenTargets.add(key);
        return true;
      });
      startRun(request, targets, false);
      matchesActivePattern = match;
    },
    undo(): void {
      if (disposed) return;
      const targets = [...channelSession.undoRestrictions.values()]
        .filter((record) => !record.replaced)
        .map((record) => record.message);
      if (!targets.length) throw new Error('There are no confirmed bans or timeouts to undo.');
      startRun({ action: 'ban', pattern: '', minutes: 10, past: 900, future: 0, reason: '' }, targets, true);
    },
    cancel(): void {
      channelSession.run?.abortController.abort();
      channelSession.run?.notifyQueueChanged?.();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribeMessages();
      unsubscribeModeration();
      clearInterval(historyExpiryTimer);
      activeRun?.abortController.abort();
      activeRun?.notifyQueueChanged?.();
      history.clear();
      messageIdsByUsername.clear();
      channelSession.attachedHosts -= 1;
      if (!channelSession.attachedHosts && !channelSession.run) sessions.delete(channel);
    },
  };
}

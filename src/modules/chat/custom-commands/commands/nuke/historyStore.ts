import { isProtectedChatter } from '~/common/chat/protectedRoles';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import { MaxPastSeconds } from './settings';
import type { NukePreview, NukePreviewCounts, NukeRequest } from './types';

const HistoryMs = MaxPastSeconds * 1000;
const PreviewRefreshMs = 50;

export interface HistoryScanResult {
  targets: ChatMessage[];
  matchedMessages: number;
  uniqueUserCount: number;
  protectedCount: number;
  sampleUsers: string[];
  expiresAt: number;
}

interface PreviewSubscription {
  changed: (message?: ChatMessage, previous?: ChatMessage) => void;
  dispose: () => void;
}

/** Rolling 30-minute per-channel chat archive indexed by message ID and lowercase username. */
export class NukeHistoryStore {
  private readonly messages = new Map<string, ChatMessage>();
  private readonly idsByUser = new Map<string, Set<string>>();
  private readonly previews = new Set<PreviewSubscription>();
  private revision = 0;

  private changed(message?: ChatMessage, previous?: ChatMessage): void {
    this.revision += 1;
    for (const preview of this.previews) preview.changed(message, previous);
  }

  get(id: string): ChatMessage | undefined {
    return this.messages.get(id);
  }

  remove(id: string): void {
    const message = this.messages.get(id);
    if (!message) return;
    const username = message.sender.username.toLowerCase();
    const ids = this.idsByUser.get(username);
    ids?.delete(id);
    if (!ids?.size) this.idsByUser.delete(username);
    this.messages.delete(id);
  }

  clear(): void {
    this.messages.clear();
    this.idsByUser.clear();
    this.changed();
  }

  dispose(): void {
    for (const preview of this.previews) preview.dispose();
    this.clear();
  }

  prune(now = Date.now()): void {
    const cutoff = now - HistoryMs;
    for (const [id, message] of this.messages) {
      if (Date.parse(message.createdAt) < cutoff) this.remove(id);
    }
  }

  archive(batch: ChatMessage[], now = Date.now()): void {
    for (const message of batch) {
      const timestamp = Date.parse(message.createdAt);
      if (!message.id || !Number.isFinite(timestamp) || timestamp < now - HistoryMs || timestamp > now + 5000) continue;

      const previous = this.messages.get(message.id);
      // A deletion can reach the archive before the feed publishes the updated row.
      if (previous?.moderationState === 'deleted' && message.moderationState !== 'deleted') continue;
      if (previous) this.remove(message.id);
      // The feed keeps a historical label after a reversal. Only active restrictions block a new scan.
      const archived =
        message.moderationActive === false && message.moderationState && message.moderationState !== 'deleted'
          ? { ...message, moderationState: undefined }
          : message;
      this.messages.set(message.id, archived);

      const username = message.sender.username.toLowerCase();
      const ids = this.idsByUser.get(username) ?? new Set<string>();
      ids.add(message.id);
      this.idsByUser.set(username, ids);
      this.changed(archived, previous);
    }
  }

  applyModeration(
    action: Exclude<ChatModerationAction, { kind: 'clear' | 'deleted' }> | { kind: 'deleted'; messageId: string },
  ): void {
    const ids =
      action.kind === 'deleted' ? [action.messageId] : (this.idsByUser.get(action.username.toLowerCase()) ?? []);
    const state: ChatModerationState | undefined =
      action.kind === 'deleted'
        ? 'deleted'
        : action.kind === 'ban'
          ? 'banned'
          : action.kind === 'timeout'
            ? 'timedout'
            : undefined;

    for (const id of ids) {
      const message = this.messages.get(id);
      if (!message || message.moderationState === 'deleted') continue;
      this.messages.set(id, { ...message, moderationState: state, moderationActive: state !== undefined });
      this.changed(message);
    }
  }

  preview(
    request: NukeRequest,
    matcher: (message: ChatMessage) => boolean,
    canModerate: (message: ChatMessage) => boolean,
  ): NukePreview {
    let version = this.revision;
    let expiresAt = Infinity;
    const read = (): NukePreviewCounts => {
      const scan = this.scan(request, matcher, canModerate, false);
      version = this.revision;
      expiresAt = scan.expiresAt;
      return {
        userCount: scan.uniqueUserCount,
        messageCount: scan.matchedMessages,
        protectedCount: scan.protectedCount,
        sampleUsers: scan.sampleUsers,
      };
    };
    let counts = read();
    return {
      request,
      getSnapshot: () => counts,
      subscribe: (listener) => {
        if (!request.pastSeconds) return () => {};
        let timer: ReturnType<typeof setTimeout> | undefined;
        let queued = false;
        let nextRefresh = 0;
        const scheduleExpiry = (): void => {
          if (Number.isFinite(expiresAt)) timer = setTimeout(refresh, Math.max(nextRefresh, expiresAt) - Date.now());
        };
        const refresh = (): void => {
          queued = false;
          nextRefresh = Date.now() + PreviewRefreshMs;
          counts = read();
          scheduleExpiry();
          listener();
        };
        const subscription: PreviewSubscription = {
          changed: (message, previous) => {
            if (queued || (message && !matcher(message) && !(previous && matcher(previous)))) return;
            // Coalesce a burst without postponing the update as more messages arrive.
            queued = true;
            clearTimeout(timer);
            timer = setTimeout(refresh, Math.max(0, nextRefresh - Date.now()));
          },
          dispose: () => {
            clearTimeout(timer);
            this.previews.delete(subscription);
          },
        };
        this.previews.add(subscription);
        if (version !== this.revision || expiresAt <= Date.now()) refresh();
        else scheduleExpiry();
        return subscription.dispose;
      },
    };
  }

  scan(
    request: NukeRequest,
    matcher: (message: ChatMessage) => boolean,
    canModerate: (message: ChatMessage) => boolean,
    collectTargets = true,
  ): HistoryScanResult {
    if (collectTargets) this.prune();
    if (request.pastSeconds === 0) {
      return {
        targets: [],
        matchedMessages: 0,
        uniqueUserCount: 0,
        protectedCount: 0,
        sampleUsers: [],
        expiresAt: Infinity,
      };
    }

    const cutoff = Date.now() - request.pastSeconds * 1000;
    const targets: ChatMessage[] = [];
    const uniqueUsers = new Set<number>();
    const sampleUsers: string[] = [];
    let matchedMessages = 0;
    let protectedCount = 0;
    let expiresAt = Infinity;

    for (const message of this.messages.values()) {
      const timestamp = Date.parse(message.createdAt);
      if (timestamp < cutoff || !matcher(message)) continue;
      if (message.moderationState) continue;
      expiresAt = Math.min(expiresAt, timestamp + request.pastSeconds * 1000 + 1);

      if (isProtectedChatter(message, request.protectRoles) || !canModerate(message)) {
        protectedCount += 1;
        continue;
      }

      matchedMessages += 1;
      const firstForUser = !uniqueUsers.has(message.sender.id);
      if (firstForUser) {
        uniqueUsers.add(message.sender.id);
        if (sampleUsers.length < 4) sampleUsers.push(message.sender.username);
      }
      if (collectTargets && (request.action === 'delete' || firstForUser)) targets.push(message);
    }

    return { targets, matchedMessages, uniqueUserCount: uniqueUsers.size, protectedCount, sampleUsers, expiresAt };
  }
}

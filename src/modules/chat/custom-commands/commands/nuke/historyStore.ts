import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import { isProtectedChatter } from './matcher';
import { MaxPastSeconds } from './settings';
import type { NukeRequest } from './types';

const HistoryMs = MaxPastSeconds * 1000;

export interface HistoryScanResult {
  targets: ChatMessage[];
  matchedMessages: number;
  uniqueUserCount: number;
  protectedCount: number;
  sampleUsers: string[];
}

/** Rolling 30-minute per-channel chat archive indexed by message ID and lowercase username. */
export class NukeHistoryStore {
  private readonly messages = new Map<string, ChatMessage>();
  private readonly idsByUser = new Map<string, Set<string>>();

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

      if (this.messages.has(message.id)) this.remove(message.id);
      this.messages.set(message.id, message);

      const username = message.sender.username.toLowerCase();
      const ids = this.idsByUser.get(username) ?? new Set<string>();
      ids.add(message.id);
      this.idsByUser.set(username, ids);
    }
  }

  applyModeration(action: Exclude<ChatModerationAction, { kind: 'clear' }>): void {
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
    }
  }

  scan(
    request: NukeRequest,
    matcher: (message: ChatMessage) => boolean,
    canModerate: (message: ChatMessage) => boolean,
  ): HistoryScanResult {
    this.prune();
    if (request.pastSeconds === 0) {
      return { targets: [], matchedMessages: 0, uniqueUserCount: 0, protectedCount: 0, sampleUsers: [] };
    }

    const cutoff = Date.now() - request.pastSeconds * 1000;
    const seenTargets = new Set<string>();
    const targets: ChatMessage[] = [];
    const uniqueUsers = new Set<number>();
    const sampleUsers: string[] = [];
    let matchedMessages = 0;
    let protectedCount = 0;

    for (const message of this.messages.values()) {
      if (Date.parse(message.createdAt) < cutoff || !matcher(message)) continue;
      if (message.moderationState) continue;

      if (isProtectedChatter(message, request.protectRoles) || !canModerate(message)) {
        protectedCount += 1;
        continue;
      }

      matchedMessages += 1;
      if (!uniqueUsers.has(message.sender.id)) {
        uniqueUsers.add(message.sender.id);
        if (sampleUsers.length < 4) sampleUsers.push(message.sender.username);
      }

      const key = request.action === 'delete' ? message.id : String(message.sender.id);
      if (seenTargets.has(key)) continue;
      seenTargets.add(key);
      targets.push(message);
    }

    return { targets, matchedMessages, uniqueUserCount: uniqueUsers.size, protectedCount, sampleUsers };
  }
}

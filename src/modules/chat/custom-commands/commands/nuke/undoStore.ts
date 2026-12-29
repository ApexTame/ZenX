import type { ChatMessage } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import type { NukeAction, NukeUndoSummary } from './types';

export interface UndoRestriction {
  message: ChatMessage;
  state: 'banned' | 'timedout';
  duration: number;
  dispatchedAt: number | null;
  echo: string | null;
  ownReversalAt?: number;
  replaced: boolean;
}

export interface UndoBatch {
  id: number;
  pattern: string;
  action: Exclude<NukeAction, 'delete'>;
  restrictions: Map<number, UndoRestriction>;
}

const MaxUndoBatches = 5;
const EchoWindowMs = 15_000;

/** Tracks up to 5 recent ban/timeout nuke batches per channel and detects external moderator overrides. */
export class NukeUndoStore {
  readonly batches: UndoBatch[] = [];
  readonly pending = new Set<UndoRestriction>();
  private readonly recentUndos = new Map<string, { kind: 'unban' | 'untimeout'; dispatchedAt: number }>();
  private readonly awaitingEcho = new Set<UndoRestriction>();

  canUndo(record: UndoRestriction): boolean {
    if (record.replaced || this.awaitingEcho.has(record) || record.dispatchedAt === null) return false;
    if (record.state === 'timedout' && Date.now() >= record.dispatchedAt + record.duration * 1000) return false;
    for (const pending of this.pending) {
      if (pending !== record && pending.message.sender.id === record.message.sender.id) return false;
    }
    return true;
  }

  private replace(record: UndoRestriction): void {
    record.replaced = true;
    this.awaitingEcho.delete(record);
  }

  confirmUndo(batch: UndoBatch, record: UndoRestriction, dispatchedAt: number): void {
    this.awaitingEcho.delete(record);
    batch.restrictions.delete(record.message.sender.id);
    this.recentUndos.set(record.message.sender.username.toLowerCase(), {
      kind: record.state === 'banned' ? 'unban' : 'untimeout',
      dispatchedAt,
    });
  }

  prune(now: number): boolean {
    for (const [user, undo] of this.recentUndos) {
      if (undo.dispatchedAt + EchoWindowMs < now) this.recentUndos.delete(user);
    }
    for (const record of this.awaitingEcho) {
      if (record.dispatchedAt !== null && record.dispatchedAt + EchoWindowMs < now) this.replace(record);
    }
    let changed = false;
    for (const batch of this.batches.slice()) {
      for (const [userId, record] of batch.restrictions) {
        if (record.dispatchedAt === null) continue;
        const expired = record.state === 'timedout' && record.dispatchedAt + record.duration * 1000 <= now;
        if (!expired && !record.replaced) continue;
        this.replace(record);
        batch.restrictions.delete(userId);
        changed = true;
      }
      this.pruneEmpty(batch);
    }
    return changed;
  }

  invalidate(userId: number): boolean {
    let changed = false;
    for (const previous of this.batches.slice()) {
      const record = previous.restrictions.get(userId);
      if (!record) continue;
      this.replace(record);
      previous.restrictions.delete(userId);
      this.pruneEmpty(previous);
      changed = true;
    }
    return changed;
  }

  recordRestriction(batch: UndoBatch, userId: number, restriction: UndoRestriction): void {
    if (restriction.replaced) return;
    // Overlapping watches can finish out of order. A late response must not reclaim a newer restriction.
    for (const earlier of this.pending) {
      if (earlier === restriction) break;
      if (earlier.message.sender.id === userId) this.replace(earlier);
    }
    this.invalidate(userId);
    batch.restrictions.set(userId, restriction);
    if (!this.batches.includes(batch)) {
      this.batches.unshift(batch);
      if (this.batches.length > MaxUndoBatches) {
        // A running watch can reinsert this batch after we stop tracking overrides for it.
        const evicted = this.batches.pop()!;
        for (const record of evicted.restrictions.values()) this.replace(record);
        evicted.restrictions.clear();
      }
    }
  }

  private availableCount(batch: UndoBatch): number {
    let count = batch.restrictions.size;
    for (const record of this.awaitingEcho) {
      if (batch.restrictions.get(record.message.sender.id) === record) count--;
    }
    return count;
  }

  findBatch(id: number | null): UndoBatch | undefined {
    return id !== null
      ? this.batches.find((entry) => entry.id === id)
      : this.batches.find((entry) => this.availableCount(entry) > 0);
  }

  pruneEmpty(batch: UndoBatch): void {
    if (batch.restrictions.size > 0) return;
    const index = this.batches.indexOf(batch);
    if (index >= 0) this.batches.splice(index, 1);
  }

  getSummaries(): NukeUndoSummary[] {
    const summaries: NukeUndoSummary[] = [];
    for (const batch of this.batches) {
      const count = this.availableCount(batch);
      if (count) summaries.push({ id: batch.id, pattern: batch.pattern, count });
    }
    return summaries;
  }

  handleModerationEvent(
    action: Exclude<ChatModerationAction, { kind: 'clear' | 'deleted' }>,
    moderatorUsername: string,
  ): boolean {
    const username = action.username.toLowerCase();
    const moderator = moderatorUsername.toLowerCase();
    const state = action.kind === 'ban' ? 'banned' : action.kind === 'timeout' ? 'timedout' : null;
    const undo = this.recentUndos.get(username);
    if (state === null) this.recentUndos.delete(username);
    let changed = false;
    let matchedEcho = false;

    const isOwnEcho = (restriction: UndoRestriction): boolean => {
      if (restriction.dispatchedAt === null || state !== restriction.state) return false;
      if (!moderator || action.moderator.toLowerCase() !== moderator) return false;
      if ('duration' in action && action.duration !== restriction.duration) return false;
      return (
        action.receivedAt >= restriction.dispatchedAt && action.receivedAt <= restriction.dispatchedAt + EchoWindowMs
      );
    };

    const inspect = (restriction: UndoRestriction): void => {
      if (restriction.replaced || restriction.message.sender.username.toLowerCase() !== username) return;
      if (restriction.echo === action.id || (!restriction.echo && isOwnEcho(restriction))) {
        restriction.echo = action.id;
        if (this.awaitingEcho.delete(restriction)) changed = true;
        matchedEcho = true;
      } else if (
        undo?.kind === action.kind &&
        moderator &&
        action.moderator.toLowerCase() === moderator &&
        action.receivedAt <= undo.dispatchedAt + EchoWindowMs &&
        restriction.dispatchedAt !== null &&
        restriction.dispatchedAt >= undo.dispatchedAt &&
        !restriction.echo
      ) {
        // A previous undo may arrive after our next POST. Require the new sanction's echo before another undo.
        this.awaitingEcho.add(restriction);
        changed = true;
      } else {
        if (state === null && moderator && action.moderator.toLowerCase() === moderator) {
          restriction.ownReversalAt = action.receivedAt;
        }
        this.replace(restriction);
      }
    };

    for (const batch of this.batches) {
      for (const [userId, restriction] of batch.restrictions) {
        inspect(restriction);
        if (!restriction.replaced) continue;
        batch.restrictions.delete(userId);
        changed = true;
      }
    }
    // An earlier action's delayed echo must not invalidate a newer request still awaiting confirmation.
    for (const restriction of this.pending) {
      if (matchedEcho) break;
      inspect(restriction);
    }
    return changed;
  }
}

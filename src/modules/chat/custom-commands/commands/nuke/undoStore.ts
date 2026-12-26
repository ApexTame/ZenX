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
  createdAt: number;
  restrictions: Map<number, UndoRestriction>;
}

const MaxUndoBatches = 5;
const EchoWindowMs = 15_000;

/** Tracks up to 5 recent ban/timeout nuke batches per channel and detects external moderator overrides. */
export class NukeUndoStore {
  readonly batches: UndoBatch[] = [];
  readonly pending = new Set<UndoRestriction>();

  recordRestriction(batch: UndoBatch, userId: number, restriction: UndoRestriction): void {
    if (restriction.replaced) return;
    batch.restrictions.set(userId, restriction);
    if (!this.batches.includes(batch)) {
      this.batches.unshift(batch);
      if (this.batches.length > MaxUndoBatches) {
        // A running watch can reinsert this batch after we stop tracking overrides for it.
        const evicted = this.batches.pop()!;
        for (const record of evicted.restrictions.values()) record.replaced = true;
        evicted.restrictions.clear();
      }
    }
  }

  findBatch(id: number | null): UndoBatch | undefined {
    return id !== null
      ? this.batches.find((entry) => entry.id === id)
      : this.batches.find((entry) => entry.restrictions.size > 0);
  }

  pruneEmpty(batch: UndoBatch): void {
    if (batch.restrictions.size > 0) return;
    const index = this.batches.indexOf(batch);
    if (index >= 0) this.batches.splice(index, 1);
  }

  getSummaries(): NukeUndoSummary[] {
    return this.batches
      .filter((batch) => batch.restrictions.size > 0)
      .map((batch) => ({
        id: batch.id,
        pattern: batch.pattern,
        action: batch.action,
        count: batch.restrictions.size,
        createdAt: batch.createdAt,
      }));
  }

  handleModerationEvent(
    action: Exclude<ChatModerationAction, { kind: 'clear' | 'deleted' }>,
    moderatorUsername: string,
  ): boolean {
    const username = action.username.toLowerCase();
    const moderator = moderatorUsername.toLowerCase();
    const state = action.kind === 'ban' ? 'banned' : action.kind === 'timeout' ? 'timedout' : null;
    let changed = false;

    const isOwnEcho = (restriction: UndoRestriction): boolean => {
      if (restriction.dispatchedAt === null || state !== restriction.state) return false;
      if (!moderator || action.moderator.toLowerCase() !== moderator) return false;
      if ('duration' in action && action.duration !== restriction.duration) return false;
      return (
        action.receivedAt >= restriction.dispatchedAt && action.receivedAt <= restriction.dispatchedAt + EchoWindowMs
      );
    };

    const inspect = (restriction: UndoRestriction): void => {
      if (restriction.message.sender.username.toLowerCase() !== username || restriction.echo === action.id) return;
      if (isOwnEcho(restriction) && !restriction.echo) {
        restriction.echo = action.id;
      } else {
        if (state === null && moderator && action.moderator.toLowerCase() === moderator) {
          restriction.ownReversalAt = action.receivedAt;
        }
        restriction.replaced = true;
      }
    };

    this.pending.forEach(inspect);
    for (const batch of this.batches) {
      for (const [userId, restriction] of batch.restrictions) {
        inspect(restriction);
        if (!restriction.replaced) continue;
        batch.restrictions.delete(userId);
        changed = true;
      }
    }
    return changed;
  }
}

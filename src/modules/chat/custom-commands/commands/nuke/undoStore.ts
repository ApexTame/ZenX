import type { ChatMessage } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import type { NukeAction, NukeUndoSummary } from './types';

export interface UndoRestriction {
  message: ChatMessage;
  state: 'banned' | 'timedout';
  duration: number;
  startedAt: number;
  echo: string | null;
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
  readonly pending = new Map<number, UndoRestriction>();

  addPending(userId: number, restriction: UndoRestriction): void {
    this.pending.set(userId, restriction);
  }

  removePending(userId: number): void {
    this.pending.delete(userId);
  }

  recordRestriction(batch: UndoBatch, userId: number, restriction: UndoRestriction): void {
    if (restriction.replaced) return;
    batch.restrictions.set(userId, restriction);
    if (!this.batches.includes(batch)) {
      this.batches.unshift(batch);
      if (this.batches.length > MaxUndoBatches) this.batches.pop();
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
      if (state !== restriction.state || !moderator || action.moderator.toLowerCase() !== moderator) return false;
      if ('duration' in action && action.duration !== restriction.duration) return false;
      return (
        action.receivedAt >= restriction.startedAt - 1000 && action.receivedAt <= restriction.startedAt + EchoWindowMs
      );
    };

    const inspectMap = (records: Map<number, UndoRestriction>, deleteOnReplace: boolean): void => {
      for (const [userId, restriction] of records) {
        if (restriction.message.sender.username.toLowerCase() !== username) continue;
        if (restriction.echo === action.id) continue;

        if (isOwnEcho(restriction) && !restriction.echo) {
          restriction.echo = action.id;
        } else {
          restriction.replaced = true;
          if (deleteOnReplace) {
            records.delete(userId);
            changed = true;
          }
        }
      }
    };

    inspectMap(this.pending, false);
    for (const batch of this.batches) inspectMap(batch.restrictions, true);
    return changed;
  }
}

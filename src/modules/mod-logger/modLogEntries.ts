import type { ChatFeedItem } from '~/types/events';

export type ModerationLogTab = 'deleted' | 'timeouts' | 'bans';

export interface ModerationLogEntry {
  id: string;
  username: string;
  detail: string;
  createdAt?: string;
}

export interface ModerationLogCollections {
  deleted: ModerationLogEntry[];
  timeouts: ModerationLogEntry[];
  bans: ModerationLogEntry[];
}

export function getModerationLogCollections(items: ChatFeedItem[]): ModerationLogCollections {
  const logs: ModerationLogCollections = { deleted: [], timeouts: [], bans: [] };

  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind === 'message' && item.message.moderationState === 'deleted') {
      logs.deleted.push({
        id: item.id,
        username: item.message.sender.username,
        detail: item.message.content || 'Empty message',
        createdAt: item.message.createdAt,
      });
    } else if (item.kind === 'event' && item.event.kind === 'timeout') {
      logs.timeouts.push({
        id: item.id,
        username: item.event.username,
        detail: `Timed out for ${formatLogDuration(item.event.duration)} by ${item.event.moderator || 'a moderator'}`,
      });
    } else if (item.kind === 'event' && item.event.kind === 'ban') {
      logs.bans.push({
        id: item.id,
        username: item.event.username,
        detail: `Permanently banned by ${item.event.moderator || 'a moderator'}`,
      });
    }
  }

  return logs;
}

function formatLogDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)}h`;
  return `${Math.round(seconds / 86_400)}d`;
}

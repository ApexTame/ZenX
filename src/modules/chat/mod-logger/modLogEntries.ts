import { formatAutoModRules } from '~/common/chat/moderation';
import { formatShortModerationDuration } from '~/common/chat/moderationDuration';
import type { ChatModerationAction } from '~/types/events';

export type ModerationLogTab = 'all' | 'deleted' | 'sanctions';
export type ModerationLogEntry = ChatModerationAction & { nukeDispatchedAt?: number };

export const modLogTabTitles: Record<ModerationLogTab, string> = {
  all: 'All actions',
  deleted: 'Deleted messages',
  sanctions: 'Timeouts & bans',
};

export function formatLogAction(entry: ModerationLogEntry): string {
  switch (entry.kind) {
    case 'deleted':
      return 'Message deleted';
    case 'clear':
      return entry.prevented ? 'Chat clear prevented' : 'Chat cleared';
    case 'ban':
      return 'Banned';
    case 'unban':
      return 'Unbanned';
    case 'untimeout':
      return 'Timeout removed';
    case 'timeout':
      return entry.duration > 0 && Number.isFinite(entry.duration)
        ? `Timed out for ${formatShortModerationDuration(entry.duration)}`
        : 'Timed out';
  }
}

export function filterModerationLogs(
  entries: readonly ModerationLogEntry[],
  tab: ModerationLogTab,
  query: string,
): readonly ModerationLogEntry[] {
  const search = query.trim().toLocaleLowerCase();
  return entries.filter((entry) => {
    if (tab === 'deleted' && entry.kind !== 'deleted') return false;
    if (tab === 'sanctions' && (entry.kind === 'deleted' || entry.kind === 'clear')) return false;
    if (!search) return true;
    const details =
      entry.kind === 'deleted'
        ? [
            entry.message?.sender.username,
            entry.message?.content,
            entry.messageId,
            ...(entry.autoModeration
              ? ['automod', ...entry.autoModeration.rules, ...formatAutoModRules(entry.autoModeration.rules)]
              : []),
          ]
        : entry.kind === 'clear'
          ? []
          : [entry.username, entry.moderator, 'message' in entry ? entry.message?.content : ''];
    return [formatLogAction(entry), ...details].join(' ').toLocaleLowerCase().includes(search);
  });
}

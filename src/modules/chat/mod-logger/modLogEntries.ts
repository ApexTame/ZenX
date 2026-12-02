import { formatAutoModRules } from '~/common/chat/moderation';
import type { ChatModerationAction } from '~/types/events';

export type ModerationLogTab = 'all' | 'deleted' | 'sanctions';
export type ModerationLogEntry = ChatModerationAction;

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
        ? `Timed out for ${formatLogDuration(entry.duration)}`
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

function formatLogDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)}h`;
  return `${Math.round(seconds / 86_400)}d`;
}

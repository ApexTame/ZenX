import { normalizeKeywordText } from '~/common/moderation';
import type { ChatMessage } from '~/types/chat';
import type { ChatFeedItem } from '~/types/events';
import type { CustomCommand } from '~/modules/custom-commands/types';

export type BulkAction = 'delete' | 'timeout' | 'ban';

export interface ActionArguments {
  action: BulkAction;
  phrase: string;
  timeoutMinutes?: number;
}

const DEFAULT_TIMEOUT_MINUTES = 10;
const MAX_TIMEOUT_MINUTES = 7 * 24 * 60;

/** Convert a command duration token to the minute value Kick expects. */
export function parseActionTimeout(value: string): number | null {
  const match = value.trim().match(/^(\d+)(m|h|d)?$/iu);
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isSafeInteger(amount) || amount < 1) return null;

  const unit = match[2]?.toLocaleLowerCase() ?? 'm';
  const minutes = unit === 'h' ? amount * 60 : unit === 'd' ? amount * 1440 : amount;
  return Number.isSafeInteger(minutes) && minutes > 0 && minutes <= MAX_TIMEOUT_MINUTES ? minutes : null;
}

export function parseActionArguments(value: string): ActionArguments | null {
  const match = value.trim().match(/^(delete|timeout|ban)\s+(.+)$/iu);
  if (!match) return null;

  const action = match[1]?.toLocaleLowerCase() as BulkAction;
  let phrase = (match[2] ?? '').trim();
  let timeoutMinutes: number | undefined;

  if (action === 'timeout') {
    const durationMatch = phrase.match(/^(\S+)\s+(.+)$/u);
    const parsedDuration = durationMatch ? parseActionTimeout(durationMatch[1] ?? '') : null;
    if (parsedDuration !== null) {
      timeoutMinutes = parsedDuration;
      phrase = durationMatch?.[2] ?? '';
    } else {
      timeoutMinutes = DEFAULT_TIMEOUT_MINUTES;
    }
  }

  phrase = phrase.replace(/^(?:"(.+)"|'(.+)')$/u, '$1$2');
  return normalizeKeywordText(phrase).length >= 3
    ? { action, phrase, ...(timeoutMinutes ? { timeoutMinutes } : {}) }
    : null;
}

export function getActionMessages(items: ChatFeedItem[], phrase: string): ChatMessage[] {
  const normalizedPhrase = normalizeKeywordText(phrase);
  return items.flatMap((item) =>
    item.kind === 'message' &&
    !item.message.moderationState &&
    normalizeKeywordText(item.message.content).includes(normalizedPhrase)
      ? [item.message]
      : [],
  );
}

export const ActionCommand: CustomCommand = {
  name: 'action',
  usage: 'action <delete | timeout [duration] | ban> <string>',
  description: 'Allows you to perform a bulk mod action across multiple users in chat with the given string.',
  moderatorOnly: true,
  execute: (argumentsText, { items, moderation }): void => {
    const parsed = parseActionArguments(argumentsText);
    if (!parsed || !moderation.access.canModerate) return;

    const matches = getActionMessages(items, parsed.phrase).filter(moderation.canModerate);
    if (parsed.action === 'delete') {
      matches.forEach(moderation.delete);
      return;
    }

    const users = [...new Map(matches.map((message) => [message.sender.id, message])).values()];
    if (parsed.action === 'timeout') users.forEach((message) => moderation.timeout(message, parsed.timeoutMinutes));
    else users.forEach(moderation.ban);
  },
};

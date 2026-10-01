import { normalizeMessageText } from '~/common/messageText';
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

  return { action, phrase, ...(timeoutMinutes ? { timeoutMinutes } : {}) };
}

function createActionMatcher(pattern: string): (content: string) => boolean {
  const quoted = pattern.match(/^(?:"(.+)"|'(.+)')$/u);
  if (!quoted && pattern.startsWith('/')) {
    const parts = pattern.match(/^\/([\s\S]+)\/([a-z]*)$/iu);
    if (!parts) throw new Error('Use /pattern/flags for regex, or put a literal phrase in quotes.');

    let expression: RegExp;
    try {
      expression = new RegExp(parts[1], parts[2]);
    } catch {
      throw new Error('Invalid regex pattern or flags.');
    }
    if (expression.test('')) throw new Error('The regex must not match an empty message.');

    return (content): boolean => {
      expression.lastIndex = 0;
      return expression.test(content);
    };
  }

  const phrase = normalizeMessageText(quoted ? (quoted[1] ?? quoted[2] ?? '') : pattern);
  if (phrase.length < 3) throw new Error('Enter a phrase with at least three characters.');
  return (content): boolean => normalizeMessageText(content).includes(phrase);
}

export function getActionMessages(items: ChatFeedItem[], phrase: string): ChatMessage[] {
  const matches = createActionMatcher(phrase);
  return items.flatMap((item) =>
    item.kind === 'message' && !item.message.moderationState && matches(item.message.content) ? [item.message] : [],
  );
}

export const ActionCommand: CustomCommand = {
  name: 'action',
  usage: 'action <action> <pattern>',
  description: 'Match a phrase or /regex/flags. For timeout, put a duration such as 10m or 1h before the pattern.',
  helpText: [
    'Delete matching messages, or ban or time out their authors in recent chat.',
    '/action delete unwanted phrase',
    '/action timeout 10m unwanted phrase',
    '/action ban unwanted phrase',
    'For messages that vary, use /pattern/flags instead of a phrase. Add i to ignore letter case.',
    '/action delete /^\\d+$/',
    '/action timeout 10m /offer-\\d+/i',
    'Timeout durations use m for minutes, h for hours, or d for days. The default is 10 minutes; the maximum is 7 days.',
    'Only matching recent messages are included. Check your pattern carefully before applying a ban or timeout.',
  ].join('\n'),
  moderatorOnly: true,
  execute: (argumentsText, { items, moderation }): string | void => {
    const parsed = parseActionArguments(argumentsText);
    if (!parsed) return 'Use /action delete, ban, or timeout followed by a phrase or /regex/flags.';
    if (!moderation.access.canModerate) return;

    let matches: ChatMessage[];
    try {
      matches = getActionMessages(items, parsed.phrase).filter(moderation.canModerate);
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not match this pattern.';
    }
    if (!matches.length) return 'No messages match this pattern that you can moderate.';
    if (parsed.action === 'delete') {
      matches.forEach(moderation.delete);
      return;
    }

    const users = [...new Map(matches.map((message) => [message.sender.id, message])).values()];
    if (parsed.action === 'timeout') users.forEach((message) => moderation.timeout(message, parsed.timeoutMinutes));
    else users.forEach(moderation.ban);
  },
};

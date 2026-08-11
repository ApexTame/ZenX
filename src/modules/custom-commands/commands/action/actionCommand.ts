import { normalizeKeywordText } from '~/common/moderation';
import type { ChatMessage } from '~/types/chat';
import type { ChatFeedItem } from '~/types/events';
import type { CustomCommand } from '~/modules/custom-commands/types';

export type BulkAction = 'delete' | 'timeout' | 'ban';

export interface ActionArguments {
  action: BulkAction;
  phrase: string;
}

export function parseActionArguments(value: string): ActionArguments | null {
  const match = value.trim().match(/^(delete|timeout|ban)\s+(.+)$/iu);
  if (!match) return null;

  const action = match[1]?.toLocaleLowerCase() as BulkAction;
  const phrase = (match[2] ?? '').trim().replace(/^(?:"(.+)"|'(.+)')$/u, '$1$2');
  return normalizeKeywordText(phrase).length >= 3 ? { action, phrase } : null;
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
  usage: 'action <delete | timeout | ban> <string>',
  description: 'Allows you to perform a bulk action on messages in chat that match a given string',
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
    if (parsed.action === 'timeout') users.forEach((message) => moderation.timeout(message));
    else users.forEach(moderation.ban);
  },
};

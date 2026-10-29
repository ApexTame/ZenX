import { ActionCommand } from '~/modules/custom-commands/commands/action/actionCommand';
import type { CustomCommand } from '~/modules/custom-commands/types';

const HelpCommand: CustomCommand = {
  name: 'help',
  usage: 'help [command]',
  description: 'Show help and examples for ZenX commands.',
  helpText: 'Use /help action for bulk moderation help and examples.',
  moderatorOnly: false,
  execute: (argumentsText, { moderation }) => {
    const name = argumentsText.trim().replace(/^\//u, '').toLocaleLowerCase();
    const command = name ? CustomCommands.find((candidate) => candidate.name === name) : HelpCommand;
    if (!command || (command.moderatorOnly && !moderation.access.canModerate))
      return 'No ZenX command found. Use /help action for bulk moderation help.';
    return { help: command };
  },
};

export const CustomCommands: CustomCommand[] = [ActionCommand, HelpCommand];

const KickCommandNames: string[] = [
  'ban',
  'category',
  'clear',
  'emoteonly',
  'followonly',
  'kpp',
  'mod',
  'multi',
  'og',
  'poll',
  'polldelete',
  'prediction',
  'raid',
  'slow',
  'subonly',
  'timeout',
  'title',
  'unban',
  'unmod',
  'unog',
  'unvip',
  'user',
  'vip',
];

export interface CommandUsagePart {
  text: string;
  highlightLength: number;
}

function isCommandEnabled(command: CustomCommand, actionCommand: boolean): boolean {
  return command !== ActionCommand || actionCommand;
}

export function getQuickCommandQuery(value: string, actionCommand: boolean): string | null {
  const query = value.match(/^([\w-]{1,40})$/u)?.[1];
  if (!query) return null;

  const search = query.toLocaleLowerCase();
  const customCommandMatch = CustomCommands.some(
    (command) => isCommandEnabled(command, actionCommand) && command.name.startsWith(search),
  );
  return customCommandMatch || KickCommandNames.some((command) => command.startsWith(search)) ? query : null;
}

function isUsagePlaceholder(value: string): boolean {
  return /^(?:<.+>|\[.+\])$/u.test(value);
}

function getPlaceholderHighlightLength(placeholder: string, argument: string, completed: boolean): number {
  if (!argument) return 0;
  if (completed || argument.length >= placeholder.length - 2) return placeholder.length;
  return argument.length + 1;
}

export function getCustomCommandUsageParts(usage: string, value: string): CommandUsagePart[] {
  const [commandName = '', ...usageArguments] = usage.split(/\s+/u);
  const input = value.trimStart().match(/^\/(\S*)(?:\s+([\s\S]*))?$/u);
  const commandQuery = input?.[1] ?? '';
  const argumentTokens = (input?.[2] ?? '').trim().split(/\s+/u).filter(Boolean);
  const matchesCommand = commandName.toLocaleLowerCase().startsWith(commandQuery.toLocaleLowerCase());
  const parts: CommandUsagePart[] = [
    {
      text: commandName,
      highlightLength: matchesCommand ? Math.min(commandQuery.length, commandName.length) : 0,
    },
  ];

  let argumentIndex = 0;
  usageArguments.forEach((token, index) => {
    parts.push({ text: ' ', highlightLength: 0 });
    const argument = argumentTokens[argumentIndex];
    if (!isUsagePlaceholder(token)) {
      parts.push({ text: token, highlightLength: 0 });
      return;
    }

    const lastPlaceholder = !usageArguments.slice(index + 1).some(isUsagePlaceholder);
    const argumentText = lastPlaceholder ? argumentTokens.slice(argumentIndex).join(' ') : (argument ?? '');
    const completed = !lastPlaceholder && argumentTokens.length > argumentIndex + 1;
    parts.push({
      text: token,
      highlightLength: getPlaceholderHighlightLength(token, argumentText, completed),
    });
    argumentIndex += lastPlaceholder ? argumentTokens.length - argumentIndex : 1;
  });

  return parts;
}

export function findCustomCommand(
  value: string,
  actionCommand: boolean,
): { command: CustomCommand; argumentsText: string } | null {
  const match = value.trim().match(/^\/(\S+)(?:\s+(.*))?$/u);
  if (!match) return null;

  const name = match[1]?.toLocaleLowerCase();
  const command = CustomCommands.find(
    (candidate) => isCommandEnabled(candidate, actionCommand) && candidate.name === name,
  );
  return command ? { command, argumentsText: match[2] ?? '' } : null;
}

export function filterCustomCommands(value: string, canModerate: boolean, actionCommand: boolean): CustomCommand[] {
  const query = value.trimStart().slice(1).split(/\s/u, 1)[0]?.toLocaleLowerCase() ?? '';
  return CustomCommands.filter(
    (command) =>
      isCommandEnabled(command, actionCommand) &&
      (!command.moderatorOnly || canModerate) &&
      command.name.startsWith(query),
  );
}

export function getCustomCommandCompletion(
  commands: CustomCommand[],
  selectedIndex: number | null,
  value: string,
): CustomCommand | null {
  if (selectedIndex !== null) return commands[selectedIndex] ?? null;

  const query = value.trimStart().match(/^\/(\S+)/u)?.[1] ?? '';
  return query && commands.length === 1 ? (commands[0] ?? null) : null;
}

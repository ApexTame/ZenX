import { NukeCommand, UndoCommand } from '~/modules/custom-commands/commands/nuke/nukeCommand';
import { RegexCommand } from '~/modules/custom-commands/commands/regex/regexCommand';
import type { CustomCommand } from '~/modules/custom-commands/types';

const HelpCommand: CustomCommand = {
  name: 'help',
  usage: 'help [command]',
  description: 'Show command help.',
  helpText: 'Use /help nuke or /help regex for help and examples.',
  moderatorOnly: false,
  execute: (argumentsText, { moderation }) => {
    const name = argumentsText.trim().replace(/^\//u, '').toLocaleLowerCase();
    const command = name ? CustomCommands.find((candidate) => hasCommandName(candidate, name)) : HelpCommand;
    if (!command || (command.moderatorOnly && !moderation.access.canModerate))
      return 'Unknown command. Try /help nuke or /help regex.';
    return { help: command };
  },
};

export const CustomCommands: CustomCommand[] = [NukeCommand, UndoCommand, RegexCommand, HelpCommand];

function hasCommandName(command: CustomCommand, name: string): boolean {
  return command.name === name || command.aliases?.includes(name) === true;
}

function matchesCommandQuery(command: CustomCommand, query: string): boolean {
  return command.name.startsWith(query) || command.aliases?.some((alias) => alias.startsWith(query)) === true;
}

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
  return (command !== NukeCommand && command !== UndoCommand) || actionCommand;
}

export function getQuickCommandQuery(value: string, actionCommand: boolean): string | null {
  const query = value.match(/^([\w-]{1,40})$/u)?.[1];
  if (!query) return null;

  const search = query.toLocaleLowerCase();
  const customCommandMatch = CustomCommands.some(
    (command) => isCommandEnabled(command, actionCommand) && matchesCommandQuery(command, search),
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

function getNukeUsageArguments(argumentsText: string, tokens: string[]): string[] {
  const first = tokens[0]?.toLocaleLowerCase();
  if (!first) return ['[action]', '<pattern>'];

  const action = ['delete', 'timeout', 'ban', 'cancel'].find(
    (candidate) =>
      candidate.startsWith(first) && (candidate === first || (tokens.length === 1 && !/\s$/u.test(argumentsText))),
  );
  if (!action) return ['<pattern>'];
  if (action === 'cancel') return [action];
  if (action === 'timeout') {
    const duration = tokens[1];
    if (!duration) return [action, '[duration]', '<pattern>'];
    if (/^\d+(?:m|h|d|s)?$/iu.test(duration)) return [action, duration, '<pattern>'];
  }
  return [action, '<pattern>'];
}

export function getCustomCommandUsageParts(usage: string, value: string): CommandUsagePart[] {
  const [baseName = '', ...defaultArguments] = usage.split(/\s+/u);
  const input = value.trimStart().match(/^\/(\S*)(?:\s+([\s\S]*))?$/u);
  const commandQuery = input?.[1] ?? '';
  const argumentsText = input?.[2] ?? '';
  const argumentTokens = argumentsText.trim().split(/\s+/u).filter(Boolean);
  const command = CustomCommands.find((candidate) => candidate.name === baseName);
  const commandName = command?.aliases?.includes(commandQuery.toLocaleLowerCase())
    ? commandQuery.toLocaleLowerCase()
    : baseName;
  const helpTarget =
    commandName === 'help'
      ? CustomCommands.find((candidate) =>
          hasCommandName(candidate, argumentsText.trim().toLocaleLowerCase().replace(/^\//u, '')),
        )
      : undefined;
  const usageArguments =
    commandName === 'nuke'
      ? getNukeUsageArguments(argumentsText, argumentTokens)
      : helpTarget
        ? argumentTokens
        : defaultArguments;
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
      const matched = argument !== undefined && token.toLocaleLowerCase().startsWith(argument.toLocaleLowerCase());
      parts.push({ text: token, highlightLength: matched ? argument.length : 0 });
      if (matched) argumentIndex += 1;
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
  const match = value.trim().match(/^\/(\S+)(?:\s+([\s\S]*))?$/u);
  if (!match) return null;

  const name = match[1]?.toLocaleLowerCase();
  const command = CustomCommands.find(
    (candidate) => isCommandEnabled(candidate, actionCommand) && hasCommandName(candidate, name),
  );
  return command ? { command, argumentsText: match[2] ?? '' } : null;
}

export function filterCustomCommands(value: string, canModerate: boolean, actionCommand: boolean): CustomCommand[] {
  const query = value.trimStart().slice(1).split(/\s/u, 1)[0]?.toLocaleLowerCase() ?? '';
  return CustomCommands.filter(
    (command) =>
      isCommandEnabled(command, actionCommand) &&
      (!command.moderatorOnly || canModerate) &&
      matchesCommandQuery(command, query),
  );
}

export function getCustomCommandCompletion(
  commands: CustomCommand[],
  selectedIndex: number | null,
  value: string,
): CustomCommand | null {
  const query = value.trimStart().match(/^\/(\S*)\s*$/u)?.[1];
  if (query === undefined) return null;
  if (selectedIndex !== null) return commands[selectedIndex] ?? null;

  return query && commands.length === 1 ? (commands[0] ?? null) : null;
}

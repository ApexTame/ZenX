import { ActionCommand } from '~/modules/custom-commands/commands/action/actionCommand';
import type { CustomCommand } from '~/modules/custom-commands/types';

export const CustomCommands: CustomCommand[] = [ActionCommand];

export function findCustomCommand(value: string): { command: CustomCommand; argumentsText: string } | null {
  const match = value.trim().match(/^\/(\S+)(?:\s+(.*))?$/u);
  if (!match) return null;

  const name = match[1]?.toLocaleLowerCase();
  const command = CustomCommands.find((candidate) => candidate.name === name);
  return command ? { command, argumentsText: match[2] ?? '' } : null;
}

export function filterCustomCommands(value: string, canModerate: boolean): CustomCommand[] {
  const query = value.trimStart().slice(1).split(/\s/u, 1)[0]?.toLocaleLowerCase() ?? '';
  return CustomCommands.filter((command) => (!command.moderatorOnly || canModerate) && command.name.startsWith(query));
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

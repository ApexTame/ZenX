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

export function getCustomCommandCompletion(value: string, canModerate: boolean): CustomCommand | null {
  const commandText = value.trimStart();
  if (!/^\/\S*$/u.test(commandText)) return null;
  return filterCustomCommands(commandText, canModerate)[0] ?? null;
}

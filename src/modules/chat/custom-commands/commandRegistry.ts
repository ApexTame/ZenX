import type { ChatCommand, CommandPart } from './types';
import { isNukeAction, readNukeInput } from './commands/nuke/parse';
import { getNukeDefaults } from './commands/nuke/settings';

export const commands: ChatCommand[] = [
  {
    name: 'nuke',
    description: 'Delete, time out or ban matching spam. /help nuke',
    usage: 'nuke <action> <pattern> [past:future]',
    moderatorOnly: true,
    help: [
      'Usage: /nuke [action] <phrase or /regex/i> [past:future] [reason]',
      '/nuke ban unwanted phrase 5m:2m — search 5 minutes back and keep matching for 2 minutes.',
      '/nuke 10m unwanted phrase 3m — a 10-minute timeout, looking back 3 minutes.',
      'Actions: delete, ban, timeout or 1m–7d. Omit to use your defaults. History: up to 15m collected; future: up to 10m. Use 0 to disable either window.',
      'Quote phrases containing time values or when adding a reason. /nuke cancel stops. /undo lifts bans/timeouts; deletions cannot be restored. You, moderators and staff are protected.',
    ],
  },
  {
    name: 'regex',
    description: 'Generate a format regex and copy it.',
    usage: 'regex <sample>',
    moderatorOnly: false,
    help: [
      'Usage: /regex <copied spam sample>',
      '/regex 1903895920 → /^\\d{10}$/u — matches different 10-digit numbers.',
      'Keeps words and domains, matching changing numbers, IDs and referral codes. Add --loose before the sample for varying lengths.',
      'Copies the regex to paste wherever you need it. No moderation actions are performed.',
    ],
  },
  {
    name: 'undo',
    description: 'Undo the last nuke’s bans and timeouts.',
    usage: 'undo',
    moderatorOnly: true,
    help: [
      'Use /undo to lift successful bans and timeouts from your last nuke in this channel. Deletions cannot be restored.',
    ],
  },
  {
    name: 'help',
    description: 'Show command help.',
    usage: 'help [command]',
    moderatorOnly: false,
    help: ['Use /help nuke, /help regex or /help undo.'],
  },
];

const nativeCommands = [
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
function normalizeCommandName(name: string): string {
  const lower = name.toLowerCase();
  return lower === 'regx' ? 'regex' : lower;
}

export function findCommand(name: string): ChatCommand | undefined {
  const normalized = normalizeCommandName(name);
  return commands.find((command) => command.name === normalized);
}

export function commandSuggestions(value: string, moderator: boolean, nukeEnabled: boolean): ChatCommand[] {
  const query = normalizeCommandName(value.trimStart().replace(/^\//u, '').split(/\s/u)[0]);
  return commands.filter((command) => {
    if (!command.name.startsWith(query)) return false;
    if (command.moderatorOnly && !moderator) return false;
    if (!nukeEnabled && (command.name === 'nuke' || command.name === 'undo')) return false;
    return true;
  });
}

export function readCommand(value: string): { name: string; argumentsText: string } | null {
  const match = value.trimStart().match(/^\/(\S+)(?:\s+([\s\S]*))?$/u);
  if (!match) return null;
  return { name: normalizeCommandName(match[1]), argumentsText: match[2] ?? '' };
}

/** Shared with emote Tab completion; arguments are never treated as a command name. */
export function getQuickCommandQuery(value: string, nukeEnabled: boolean): string | null {
  if (!/^[\w-]{1,40}$/u.test(value)) return null;
  const hasCustomMatch = commandSuggestions('/' + value, true, nukeEnabled).length > 0;
  const hasNativeMatch = nativeCommands.some((name) => name.startsWith(value.toLowerCase()));
  return hasCustomMatch || hasNativeMatch ? value : null;
}

function placeholder(text: string, complete: boolean, partial = 0): CommandPart {
  return { text, filled: complete ? text.length : Math.min(partial, text.length) };
}

function nukeArgumentParts(argumentsText: string): CommandPart[] {
  if (argumentsText.trim().toLowerCase() === 'cancel') {
    return [placeholder('cancel', true)];
  }

  const parsed = readNukeInput(argumentsText, getNukeDefaults());
  const { action, duration, pattern, time } = parsed.entered;
  const completeAction = isNukeAction(action) || /^\d+[smhd]$/iu.test(action);
  const actionProgress = action ? action.length + 1 : 0;
  const parts = [placeholder('<action>', completeAction, actionProgress)];

  if (action === 'timeout') parts.push(placeholder('[duration]', Boolean(duration)));
  parts.push(placeholder('<pattern>', Boolean(pattern)));
  parts.push(placeholder('[past:future]', Boolean(time) && !parsed.error));
  return parts;
}

function helpArgumentParts(argumentsText: string): CommandPart[] {
  const target = normalizeCommandName(argumentsText.trim().replace(/^\//u, ''));
  if (findCommand(target)) return [placeholder(target, true)];
  return [placeholder('[command]', false, target ? target.length + 1 : 0)];
}

export function commandParts(command: ChatCommand, value: string): CommandPart[] {
  const input = readCommand(value);
  const typedName = input?.name ?? value.trimStart().slice(1);
  const argumentsText = input?.argumentsText ?? '';
  const parts = [placeholder(command.name, false, typedName.length)];
  let argumentsParts: CommandPart[] = [];

  switch (command.name) {
    case 'nuke':
      argumentsParts = nukeArgumentParts(argumentsText);
      break;
    case 'regex':
      argumentsParts = [placeholder('<sample>', Boolean(argumentsText.trim()))];
      break;
    case 'help':
      argumentsParts = helpArgumentParts(argumentsText);
      break;
  }

  for (const part of argumentsParts) parts.push({ text: ' ', filled: 0 }, part);
  return parts;
}

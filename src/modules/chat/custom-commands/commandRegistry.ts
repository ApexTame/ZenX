import type { ChatCommand, CommandPart } from './types';
import { parseNukeCommand } from './commands/nuke/parse';
import { getNukeDefaults } from './commands/nuke/settings';

export const commands: ChatCommand[] = [
  {
    name: 'nuke',
    description: 'Bulk delete, time out, or ban matching spam with live preview. /help nuke',
    usage: 'nuke <pattern> [action] [past:future] [reason]',
    moderatorOnly: true,
    help: [
      'Usage: /nuke <phrase or /regex/i> [action] [past:future] [reason] (or /nuke <action> <pattern> [past:future] [reason])',
      'Examples: /nuke free nitro 10m 5m:2m · /nuke /(scam|phish)/i ban 5m:5m raid · /nuke ban free kicks 3m',
      'Actions: delete, ban, timeout, or 1m–7d (omitting uses your default action and duration). Windows: up to 30m past and 30m follow-up.',
      'Controls: /nuke status · /nuke stop [#id] · /undo [#id] (keeps your last 5 nukes; deletions cannot be restored).',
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
    description: 'Undo bans and timeouts from recent nukes.',
    usage: 'undo [#id]',
    moderatorOnly: true,
    help: [
      'Use /undo (or /undo #id) to lift confirmed bans and timeouts from your recent nukes in this channel. Deletions cannot be restored.',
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
  const query = normalizeCommandName(value.trimStart().replace(/^\//u, '').split(/\s/u)[0] ?? '');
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
  return { name: normalizeCommandName(match[1]!), argumentsText: match[2] ?? '' };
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
  const trimmed = argumentsText.trim().toLowerCase();
  if (trimmed === 'stop' || trimmed === 'cancel' || trimmed === 'clear') return [placeholder(trimmed, true)];
  if (trimmed === 'status' || trimmed === 'list') return [placeholder(trimmed, true)];
  if (trimmed.startsWith('undo')) return [placeholder('undo', true)];

  const parsed = parseNukeCommand(argumentsText, getNukeDefaults());
  const entered = parsed.kind === 'run' || parsed.kind === 'error' ? parsed.entered : null;

  return [
    placeholder('<pattern>', Boolean(entered?.pattern)),
    placeholder('[action]', Boolean(entered?.action)),
    placeholder('[past:future]', Boolean(entered?.time) && parsed.error === null),
  ];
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
    case 'undo':
      argumentsParts = [placeholder('[#id]', Boolean(argumentsText.trim()))];
      break;
    case 'help':
      argumentsParts = helpArgumentParts(argumentsText);
      break;
  }

  for (const part of argumentsParts) parts.push({ text: ' ', filled: 0 }, part);
  return parts;
}

import type { CustomCommand } from '~/modules/custom-commands/types';
import { createNukeMatcher, parseNukeArguments } from './nukeMatching';
import { getNukeDefaults, getNukeNormalize } from './nukeSettings';

export const NukeCommand: CustomCommand = {
  name: 'nuke',
  usage: 'nuke [action] <pattern>',
  description: 'Delete, time out or ban matching spam. Use /help nuke for examples.',
  helpText: [
    'Delete matching messages, or time out or ban their authors. Commands run immediately.',
    '/nuke delete unwanted phrase',
    '/nuke timeout 10m --past 5m unwanted phrase',
    '/nuke ban --user /^spam_\\d+$/i',
    '/nuke delete --exact repeated message',
    '/nuke timeout 1h --watch 2m unwanted phrase',
    'Put options before the pattern. --user matches usernames; --exact matches the whole text; --word matches whole words.',
    'Normalized literal matches ignore case, invisible characters, full-width text and common lookalike letters. Use --raw for case-sensitive original text.',
    'Regex matches original text and supports a safe subset of JavaScript regex. Complex repeated groups and lookarounds are rejected.',
    'Looks back 15 minutes in collected chat. --past 5m narrows the window; --watch 2m keeps matching new messages.',
    'Timeouts: 1m–7d. Future matching: up to 10 minutes. History is collected while enabled; older server messages are not downloaded.',
    'Your account, the broadcaster, moderators and staff are protected. Bans and timeouts are applied once per user.',
    'Use /nuke cancel to stop. Use /undo to lift successful bans/timeouts from your last nuke. Deletions cannot be restored.',
    'Omit the action to use your Nuke settings. Use Find spam patterns above for suggestions.',
  ].join('\n'),
  moderatorOnly: true,
  execute: (value, { moderation }) => {
    if (!moderation.access.canModerate) return 'Moderator access is required.';
    if (value.trim().toLowerCase() === 'cancel') return { cancelNuke: true };
    if (value.trim().toLowerCase() === 'patterns') return { nukePatterns: true };
    if (!value.trim()) return { help: NukeCommand };
    try {
      const args = parseNukeArguments(value, getNukeDefaults());
      args.normalize = args.normalize && getNukeNormalize();
      createNukeMatcher(args);
      return { nuke: args };
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not read this nuke command.';
    }
  },
};

export const UndoCommand: CustomCommand = {
  name: 'undo',
  usage: 'undo',
  description: 'Undo bans and timeouts from your last nuke.',
  helpText:
    'Use /undo to lift successful bans and timeouts from your last nuke in this channel. Deleted messages cannot be restored.',
  moderatorOnly: true,
  execute: (value) => (value.trim() ? 'Use /undo with no arguments.' : { undoNuke: true }),
};

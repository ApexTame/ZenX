import type { CustomCommand } from '~/modules/custom-commands/types';
import { parseNukeArguments } from './nukeMatching';
import { getNukeDefaults } from './nukeSettings';

export const NukeCommand: CustomCommand = {
  name: 'nuke',
  usage: 'nuke [action] <pattern>',
  description: 'Delete, time out or ban matching spam. /help nuke',
  helpText: [
    'Usage: /nuke [action] <phrase or /regex/i>',
    'Actions: delete, timeout [1m–7d], ban. Omit to use your default.',
    '/nuke timeout 10m unwanted phrase',
    '/nuke ban /spam[0-9]/i',
    'Runs immediately on the last 15 minutes of collected chat. You, moderators and staff are protected.',
    'Before the pattern: --past 5m, --watch 2m, --user, --exact, --word, --raw.',
    '/regex <phrase> copies a regex. Phrases handle disguised text; regex uses its own flags.',
    '/nuke cancel stops. /undo lifts bans/timeouts. Deletions cannot be restored.',
  ].join('\n'),
  moderatorOnly: true,
  execute: (value, { moderation }) => {
    if (!moderation.access.canModerate) return 'Moderator access is required.';
    if (value.trim().toLowerCase() === 'cancel') return { cancelNuke: true };
    if (!value.trim()) return { help: NukeCommand };
    try {
      return { nuke: parseNukeArguments(value, getNukeDefaults()) };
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

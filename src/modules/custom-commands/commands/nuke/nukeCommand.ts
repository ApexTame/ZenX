import type { CustomCommand } from '~/modules/custom-commands/types';
import { createNukeMatcher, parseNukeArguments } from './nukeMatching';
import { getNukeDefaults, getNukeNormalize } from './nukeSettings';

export const NukeCommand: CustomCommand = {
  name: 'nuke',
  usage: 'nuke [action] [options] <pattern>',
  description:
    'Find coordinated spam across up to 5,000 collected messages. Review targets before applying moderation.',
  helpText: [
    'Find a phrase or regex in collected chat, review the matches, then delete messages, time out users, or ban users.',
    '/nuke delete unwanted phrase',
    '/nuke timeout 10m --past 5m unwanted phrase',
    '/nuke ban --user /^spam_\\d+$/i',
    '/nuke delete --exact repeated message',
    '/nuke timeout 1h --watch 2m unwanted phrase',
    'Put options before the pattern. --user matches usernames; --exact matches the whole text; --word matches whole words.',
    'Normalized literal matches ignore case, invisible characters, full-width text and common lookalike letters. Use --raw for case-sensitive original text.',
    'Regex matches original text and supports a safe subset of JavaScript regex. Complex repeated groups and lookarounds are rejected.',
    'Timeouts: 1m–7d. --past limits lookback; 0 uses all retained history. --watch continues matching new messages for up to 10 minutes.',
    'History holds up to 5,000 messages collected while enabled, independently of visible chat. It does not download older messages.',
    'Your account, the broadcaster, moderators and staff are protected. Bans and timeouts are applied once per user.',
    'Use /nuke cancel or Stop to cancel queued actions and future matching. Completed actions remain applied.',
    'Omit the action to use your Nuke settings. Use /nuke patterns to discover repeated spam across multiple users.',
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

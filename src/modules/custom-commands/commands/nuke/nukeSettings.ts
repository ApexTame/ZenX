import { readModuleSetting } from '~/db/moduleSettings';
import type { NukeDefaults } from '~/modules/custom-commands/commands/nuke/nukeMatching';

export const NukeSettingIds = {
  enabled: 'nuke-command',
  action: 'nuke-default-action',
  timeout: 'nuke-timeout-minutes',
  past: 'nuke-lookback-seconds',
  watch: 'nuke-watch-seconds',
  normalize: 'nuke-normalize-text',
  suggestions: 'nuke-pattern-suggestions',
} as const;

function readNumber(id: string, fallback: number, minimum: number, maximum: number): number {
  const stored = readModuleSetting(id);
  const value =
    typeof stored === 'number' ? stored : typeof stored === 'string' && stored.trim() ? Number(stored) : NaN;
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

export function getNukeDefaults(): NukeDefaults {
  const storedAction = readModuleSetting(NukeSettingIds.action);
  const action = storedAction === 'delete' || storedAction === 'ban' ? storedAction : 'timeout';
  return {
    action,
    timeoutMinutes: readNumber(NukeSettingIds.timeout, 10, 1, 10_080),
    pastSeconds: readNumber(NukeSettingIds.past, 0, 0, 86_400),
    watchSeconds: readNumber(NukeSettingIds.watch, 0, 0, 600),
  };
}

export function getNukeNormalize(): boolean {
  return readModuleSetting(NukeSettingIds.normalize) !== false;
}

export function getNukeSuggestionsEnabled(): boolean {
  return readModuleSetting(NukeSettingIds.suggestions) !== false;
}

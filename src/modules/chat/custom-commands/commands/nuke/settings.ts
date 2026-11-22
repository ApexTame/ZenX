import { readModuleSetting } from '~/db/moduleSettings';
import type { NukeDefaults } from './parse';

export const NUKE_ENABLED = 'nuke-command';
export const NUKE_ACTION = 'nuke-default-action';
export const NUKE_TIMEOUT = 'nuke-timeout-minutes';
export const NUKE_FUTURE = 'nuke-watch-seconds';

export function getNukeDefaults(): NukeDefaults {
  const savedAction = readModuleSetting(NUKE_ACTION);
  const savedMinutes = Number(readModuleSetting(NUKE_TIMEOUT));
  const savedFuture = Number(readModuleSetting(NUKE_FUTURE));
  const validTimeout = Number.isInteger(savedMinutes) && savedMinutes >= 1 && savedMinutes <= 10080;
  const validFuture = Number.isInteger(savedFuture) && savedFuture >= 0 && savedFuture <= 600;

  return {
    action: savedAction === 'ban' || savedAction === 'delete' ? savedAction : 'timeout',
    minutes: validTimeout ? savedMinutes : 10,
    future: validFuture ? savedFuture : 0,
  };
}

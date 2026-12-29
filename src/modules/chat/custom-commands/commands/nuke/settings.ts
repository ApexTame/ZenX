import { readModuleSetting } from '~/db/moduleSettings';
import type { NukeAction, NukeDefaults, NukeProtectRoles } from './types';

export const NUKE_ENABLED = 'nuke-command';
export const NUKE_ACTION = 'nuke-default-action';
export const NUKE_TIMEOUT = 'nuke-timeout-minutes';
export const NUKE_LOOKBACK = 'nuke-lookback-seconds';
export const NUKE_FUTURE = 'nuke-watch-seconds';
export const NUKE_REASON = 'nuke-default-reason';
export const NUKE_PROTECT = 'nuke-protect-roles';

export const MaxPastSeconds = 1800; // 30 minutes
export const MaxFutureSeconds = 1800; // 30 minutes
export const MaxTimeoutMinutes = 10080; // 7 days

export function parseDurationSeconds(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed === '0') return 0;

  const match = /^(\d+)([smhd])$/u.exec(trimmed);
  if (!match) return null;

  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === 'd' ? 86400 : unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
  const seconds = amount * multiplier;
  return Number.isSafeInteger(seconds) ? seconds : null;
}

export function formatDurationShort(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total === 0) return '0s';
  if (total % 86400 === 0) return `${total / 86400}d`;
  if (total % 3600 === 0) return `${total / 3600}h`;
  if (total % 60 === 0) return `${total / 60}m`;
  return `${total}s`;
}

export function formatTimeoutShort(minutes: number): string {
  return formatDurationShort(minutes * 60);
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function parseSavedTimeout(value: unknown): number {
  if (typeof value === 'string') {
    const asDuration = parseDurationSeconds(value);
    if (asDuration !== null && asDuration >= 60 && asDuration <= MaxTimeoutMinutes * 60 && asDuration % 60 === 0) {
      return asDuration / 60;
    }
  }
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= MaxTimeoutMinutes ? minutes : 10;
}

function parseSavedWindow(value: unknown, fallback: number, max: number): number {
  if (typeof value === 'string') {
    const asDuration = parseDurationSeconds(value);
    if (asDuration !== null && asDuration >= 0 && asDuration <= max) return asDuration;
  }
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= max ? seconds : fallback;
}

function parseSavedAction(value: unknown): NukeAction {
  return value === 'ban' || value === 'delete' || value === 'timeout' ? value : 'timeout';
}

function parseSavedProtect(value: unknown): NukeProtectRoles {
  return value === 'vips' || value === 'subs' ? value : 'mods';
}

export function getNukeDefaults(
  saved = {
    action: readModuleSetting(NUKE_ACTION),
    timeout: readModuleSetting(NUKE_TIMEOUT),
    lookback: readModuleSetting(NUKE_LOOKBACK),
    future: readModuleSetting(NUKE_FUTURE),
    reason: readModuleSetting(NUKE_REASON),
    protect: readModuleSetting(NUKE_PROTECT),
  },
): NukeDefaults {
  return {
    action: parseSavedAction(saved.action),
    timeoutMinutes: parseSavedTimeout(saved.timeout),
    pastSeconds: parseSavedWindow(saved.lookback, 300, MaxPastSeconds),
    futureSeconds: parseSavedWindow(saved.future, 0, MaxFutureSeconds),
    reason: typeof saved.reason === 'string' && saved.reason.trim() ? saved.reason.trim().slice(0, 200) : 'Nuked',
    protectRoles: parseSavedProtect(saved.protect),
  };
}

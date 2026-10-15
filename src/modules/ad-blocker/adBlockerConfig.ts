import adRules from './rules/ad-domains.json' with { type: 'json' };

export const AdBlockerSettingId = 'ad-blocker';

export const AdBlockerRulesetId = 'ad-blocker';
export const AdBlockerStatsStorageKey = '__ad-blocker-stats-v1';
export const AdRequestDomains = adRules[0].condition.requestDomains;

export const AdBlockerEnableWarning = {
  title: 'Use one adblocker on Kick',
  description:
    'Disable other adblockers on Kick before enabling ZenX. Running several can cause stuttering, audio delays, or playback problems.',
  confirmLabel: 'Enable',
};

export interface AdBlockerStats {
  segments: number;
  seconds: number;
}

export function parseAdBlockerStats(value: unknown): AdBlockerStats | null {
  const record = value !== null && typeof value === 'object' ? (value as Partial<AdBlockerStats>) : null;
  const segments = record?.segments;
  const seconds = record?.seconds;
  return typeof segments === 'number' &&
    Number.isSafeInteger(segments) &&
    segments >= 0 &&
    typeof seconds === 'number' &&
    Number.isFinite(seconds) &&
    seconds >= 0 &&
    seconds <= Number.MAX_SAFE_INTEGER
    ? { segments, seconds }
    : null;
}

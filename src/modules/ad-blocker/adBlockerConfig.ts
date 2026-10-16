import adRules from './rules/ad-domains.json' with { type: 'json' };

export const AdBlockerSettingId = 'ad-blocker';

export const AdBlockerRulesetId = 'ad-blocker';
export const AdBlockerStatsStorageKey = '__ad-blocker-stats-v1';
export const AdRequestDomains = adRules[0].condition.requestDomains;
const stateKey = 'zenx-ad-blocker-enabled';

interface AdBlockerPage {
  readonly localStorage: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  };
}

export function readAdBlockerState(page: AdBlockerPage): boolean {
  try {
    return page.localStorage.getItem(stateKey) === 'true';
  } catch {
    return false;
  }
}

export function writeAdBlockerState(page: AdBlockerPage, enabled: boolean): void {
  try {
    page.localStorage.setItem(stateKey, String(enabled));
  } catch {
    // Site storage is optional; the active controller still owns the current setting.
  }
}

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

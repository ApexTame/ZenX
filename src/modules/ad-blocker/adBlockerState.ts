import { getKickRoute } from '~/common/kickRoute';

export const AdBlockerSettingIds = {
  all: 'ad-blocker',
  live: 'ad-blocker-live',
  vod: 'ad-blocker-vod',
  endStream: 'ad-blocker-end-stream',
  banners: 'ad-blocker-banners',
  whitelist: 'ad-blocker-whitelist',
  notice: 'ad-blocker-notice',
} as const;

export type AdBlockKind = 'live' | 'vod' | 'endStream' | 'banners';
export type AdBlockerPolicy = Record<AdBlockKind, boolean>;
export interface AdBlockerPreferences extends AdBlockerPolicy {
  whitelist: string[];
}

export interface AdBlockEvent {
  occurredAt: number;
  kind: AdBlockKind;
  channel: string;
  count: number;
  seconds: number;
  phase?: 'preroll' | 'stream';
  path?: string;
}

export interface AdBlockerTotals {
  live: number;
  vod: number;
  endStream: number;
  banners: number;
  seconds: number;
}

export interface AdBlockerTotalsRecord extends AdBlockerTotals {
  id: 'lifetime';
  confirmed?: true;
}

export interface AdBlockerHistoryRecord extends AdBlockEvent {
  id: string;
  confirmed?: true;
}

export interface AdBlockerSegmentReceipt {
  fingerprint: string;
  occurredAt: number;
}

export interface AdBlockerStats extends AdBlockerTotals {
  last: AdBlockEvent | null;
  loading: boolean;
  error: string | null;
  history: AdBlockerHistoryRecord[];
}

const emptyPolicy: AdBlockerPolicy = { live: false, vod: false, endStream: false, banners: false };
const preferencesKey = 'zenx-ad-blocker-preferences';

export function normalizeAdBlockerChannel(value: string): string | null {
  let channel = value.trim().toLowerCase();
  if (/^(?:https?:\/\/)?(?:www\.)?kick\.com\//u.test(channel)) {
    try {
      channel = new URL(channel.startsWith('http') ? channel : `https://${channel}`).pathname.split('/')[1] ?? '';
    } catch {
      return null;
    }
  }
  channel = channel.replace(/^@/u, '');
  return /^[a-z0-9_-]{1,100}$/u.test(channel) ? channel : null;
}

export function parseAdBlockerWhitelist(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  try {
    const entries: unknown = JSON.parse(value);
    return Array.isArray(entries)
      ? [
          ...new Set(
            entries.flatMap((entry: unknown) => {
              const channel = typeof entry === 'string' ? normalizeAdBlockerChannel(entry) : null;
              return channel ? [channel] : [];
            }),
          ),
        ].slice(0, 100)
      : [];
  } catch {
    return [];
  }
}

export function getAdBlockerChannel(page: Window = window): string {
  return getKickRoute(page.location.pathname, page.location.search, page.location.hostname).channelSlug.toLowerCase();
}

export function getAdBlockerPolicy(preferences: AdBlockerPreferences, channel: string): AdBlockerPolicy {
  return preferences.whitelist.includes(channel.toLowerCase()) ? emptyPolicy : preferences;
}

export function readAdBlockerPreferences(page: Window): AdBlockerPreferences {
  try {
    const saved = page.localStorage.getItem(preferencesKey);
    if (saved) {
      const value = JSON.parse(saved) as Partial<AdBlockerPreferences>;
      return {
        live: value.live === true,
        vod: value.vod === true,
        endStream: value.endStream === true,
        banners: value.banners === true,
        whitelist: parseAdBlockerWhitelist(JSON.stringify(value.whitelist)),
      };
    }
    const enabled = page.localStorage.getItem('zenx-ad-blocker-enabled') === 'true';
    return { live: enabled, vod: enabled, endStream: enabled, banners: enabled, whitelist: [] };
  } catch {
    return { ...emptyPolicy, whitelist: [] };
  }
}

export function saveAdBlockerPreferences(page: Window, preferences: AdBlockerPreferences): void {
  try {
    page.localStorage.setItem(preferencesKey, JSON.stringify(preferences));
  } catch {
    // Blocking still follows the current settings when site storage is unavailable.
  }
}

export { adBlockerStats, recordAdBlock, recordAdSegments, resetAdBlockerStats } from './adBlockerHistory';

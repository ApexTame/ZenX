import { getKickRoute } from '~/common/kickRoute';
import { MaxWhitelistedChannels } from './types';
import type { AdBlockerPolicy, AdBlockerPreferences } from './types';

const PreferencesStorageKey = 'zenx-ad-blocker-preferences';
const LegacyEnabledStorageKey = 'zenx-ad-blocker-enabled';

export const DisabledPolicy: AdBlockerPolicy = {
  live: false,
  vod: false,
  endStream: false,
  banners: false,
};

export const DisabledPreferences: AdBlockerPreferences = {
  ...DisabledPolicy,
  whitelist: [],
};

export function normalizeChannelSlug(value: string): string | null {
  let channel = value.trim().toLowerCase();

  if (/^(?:https?:\/\/)?(?:www\.)?kick\.com\//u.test(channel)) {
    try {
      const url = new URL(channel.startsWith('http') ? channel : `https://${channel}`);
      channel = url.pathname.split('/')[1] ?? '';
    } catch {
      return null;
    }
  }

  channel = channel.replace(/^@/u, '');
  return /^[a-z0-9_-]{1,100}$/u.test(channel) ? channel : null;
}

export function parseWhitelist(value: unknown): string[] {
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(parsed)) return [];

    const channels = new Set<string>();
    for (const entry of parsed) {
      if (typeof entry !== 'string') continue;
      const normalized = normalizeChannelSlug(entry);
      if (normalized) channels.add(normalized);
      if (channels.size >= MaxWhitelistedChannels) break;
    }

    return [...channels];
  } catch {
    return [];
  }
}

export function getCurrentChannelSlug(page: Window = window): string {
  return getKickRoute(page.location.pathname, page.location.search, page.location.hostname).channelSlug.toLowerCase();
}

export function resolveChannelPolicy(preferences: AdBlockerPreferences, channel: string): AdBlockerPolicy {
  return preferences.whitelist.includes(channel.toLowerCase()) ? DisabledPolicy : preferences;
}

export function hasAnyBlockingEnabled(preferences: AdBlockerPolicy): boolean {
  return preferences.live || preferences.vod || preferences.endStream || preferences.banners;
}

export function preferencesEqual(left: AdBlockerPreferences, right: AdBlockerPreferences): boolean {
  return (
    left.live === right.live &&
    left.vod === right.vod &&
    left.endStream === right.endStream &&
    left.banners === right.banners &&
    left.whitelist.length === right.whitelist.length &&
    left.whitelist.every((channel, index) => channel === right.whitelist[index])
  );
}

// Synchronous snapshot read before async module settings finish hydrating so early Kick playback requests are covered.
export function readCachedPreferences(page: Window): AdBlockerPreferences {
  try {
    const raw = page.localStorage.getItem(PreferencesStorageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AdBlockerPreferences>;
      return {
        live: parsed.live === true,
        vod: parsed.vod === true,
        endStream: parsed.endStream === true,
        banners: parsed.banners === true,
        whitelist: Array.isArray(parsed.whitelist) ? parseWhitelist(parsed.whitelist) : [],
      };
    }

    const legacyEnabled = page.localStorage.getItem(LegacyEnabledStorageKey) === 'true';
    return {
      live: legacyEnabled,
      vod: legacyEnabled,
      endStream: legacyEnabled,
      banners: legacyEnabled,
      whitelist: [],
    };
  } catch {
    return { ...DisabledPreferences };
  }
}

export function cachePreferences(page: Window, preferences: AdBlockerPreferences): void {
  try {
    page.localStorage.setItem(PreferencesStorageKey, JSON.stringify(preferences));
  } catch {
    // Blocking still follows in-memory settings when site storage is unavailable.
  }
}

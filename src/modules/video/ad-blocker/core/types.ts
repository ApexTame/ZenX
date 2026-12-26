export const AdBlockerSettingIds = {
  all: 'ad-blocker',
  live: 'ad-blocker-live',
  vod: 'ad-blocker-vod',
  endStream: 'ad-blocker-end-stream',
  banners: 'ad-blocker-banners',
  whitelist: 'ad-blocker-whitelist',
  notice: 'ad-blocker-notice',
  stats: 'ad-blocker-stats',
  warningAccepted: 'ad-blocker-warning-accepted',
} as const;

export const MaxWhitelistedChannels = 100;

export const AdRequestDomains = [
  '2mdn.net',
  'adservice.google.com',
  'doubleclick.net',
  'googleadservices.com',
  'googlesyndication.com',
  'googletagservices.com',
  'imasdk.googleapis.com',
  'useinsider.com',
];

export type AdBlockKind = 'live' | 'vod' | 'endStream' | 'banners';
export type AdBlockPhase = 'preroll' | 'stream';
export type AdBlockerPolicy = Record<AdBlockKind, boolean>;

export interface AdBlockerPreferences extends AdBlockerPolicy {
  whitelist: string[];
}

export interface BlockedAdSegment {
  id: string;
  duration: number;
  preroll?: boolean;
}

export interface AdBlockEvent {
  occurredAt: number;
  kind: AdBlockKind;
  channel: string;
  count: number;
  seconds: number;
  phase?: AdBlockPhase;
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

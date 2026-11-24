export type KickRoute =
  | { kind: 'channel'; channelSlug: string }
  | { kind: 'dashboard'; channelSlug: '' }
  | { kind: 'popout'; channelSlug: string }
  | { kind: 'event'; channelSlug: string; eventId: string }
  | { kind: 'vod'; channelSlug: string; videoId: string }
  | { kind: 'clip'; channelSlug: string; clipId: string }
  | { kind: 'unknown'; channelSlug: '' };

export interface ReplaySource {
  channelSlug: string;
  startedAt: number;
  offsetSeconds: number;
  durationSeconds?: number;
}

export interface VodProgressRecord {
  videoId: string;
  seconds: number;
  duration: number;
  updatedAt: number;
}

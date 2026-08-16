import type { ChatMessage } from '~/types/chat';
import type { KickRoute } from '~/types/playback';

const ignoredRoutes = new Set([
  '',
  'browse',
  'categories',
  'category',
  'dashboard',
  'following',
  'messages',
  'search',
  'subscriptions',
]);

export function getKickRoute(pathname: string, search = '', hostname = 'kick.com'): KickRoute {
  if (hostname === 'dashboard.kick.com') {
    return { kind: 'dashboard', channelSlug: '' };
  }

  const [first = '', second = '', third = ''] = pathname.split('/').filter(Boolean);

  if (first === 'popout' && second && third === 'chat') {
    return { kind: 'popout', channelSlug: second };
  }

  if (first === 'clip' && second) {
    return { kind: 'clip', channelSlug: '', clipId: second };
  }

  if (first && second === 'videos' && third) {
    return { kind: 'vod', channelSlug: first, videoId: third };
  }

  if (first && second === 'clips' && third) {
    return { kind: 'clip', channelSlug: first, clipId: third };
  }

  const clipId = new URLSearchParams(search).get('clip');
  if (first && clipId) {
    return { kind: 'clip', channelSlug: first, clipId };
  }

  if (!ignoredRoutes.has(first)) {
    return { kind: 'channel', channelSlug: first };
  }

  return { kind: 'unknown', channelSlug: '' };
}

export function getKickRouteKey(route: KickRoute): string {
  if (route.kind === 'vod') return `vod:${route.videoId}`;
  if (route.kind === 'clip') return `clip:${route.clipId}`;
  return `${route.kind}:${route.channelSlug}`;
}

export function parseKickTimestamp(value: string): number {
  const isoValue = value.includes('T') ? value : value.replace(' ', 'T');
  const timestamp = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoValue) ? isoValue : `${isoValue}Z`);
  if (!Number.isFinite(timestamp)) throw new Error(`Kick returned an invalid playback timestamp: ${value}`);
  return timestamp;
}

export function parsePlaybackTime(value: string): number | null {
  const parts = value.trim().split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) return null;

  const [first = 0, second = 0, third] = parts;
  if (second >= 60 || (third !== undefined && third >= 60)) return null;
  return third === undefined ? first * 60 + second : first * 3_600 + second * 60 + third;
}

export function formatVodLocalTime(
  startedAt: number,
  offsetSeconds: number,
  locale?: Intl.LocalesArgument,
  timeZone?: string,
): string {
  const timestamp = startedAt + offsetSeconds * 1_000;
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone }).format(timestamp);
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(timestamp);
  return `${time} ${date}`;
}

function getReplayMessageTime(message: ChatMessage): number {
  return Date.parse(message.createdAt);
}

function findReplayMessageEnd(messages: ChatMessage[], playhead: number): number {
  let low = 0;
  let high = messages.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (getReplayMessageTime(messages[middle]) <= playhead) low = middle + 1;
    else high = middle;
  }

  return low;
}

export function sortReplayMessages(messages: Iterable<ChatMessage>): ChatMessage[] {
  return [...messages].sort((first, second) => getReplayMessageTime(first) - getReplayMessageTime(second));
}

export function selectSortedReplayMessages(messages: ChatMessage[], playhead: number, limit: number): ChatMessage[] {
  const end = findReplayMessageEnd(messages, playhead);
  const start = Math.max(0, end - Math.max(1, Math.floor(limit)));
  return messages.slice(start, end);
}

export function selectReplayMessages(messages: Iterable<ChatMessage>, playhead: number, limit: number): ChatMessage[] {
  return selectSortedReplayMessages(sortReplayMessages(messages), playhead, limit);
}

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

  if (first === 'events') {
    const channelSlug = new URLSearchParams(search).get('c')?.trim() ?? '';
    return second && channelSlug
      ? { kind: 'event', channelSlug, eventId: second }
      : { kind: 'unknown', channelSlug: '' };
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
  if (route.kind === 'event') return `event:${route.eventId}:${route.channelSlug}`;
  return `${route.kind}:${route.channelSlug}`;
}

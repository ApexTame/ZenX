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

const unknownRoute: KickRoute = { kind: 'unknown', channelSlug: '' };

export function getKickRoute(pathname: string, search = '', hostname = 'kick.com'): KickRoute {
  if (hostname === 'dashboard.kick.com') {
    return { kind: 'dashboard', channelSlug: '' };
  }

  if (pathname === '/' || pathname === '') return unknownRoute;

  const [first = '', second = '', third = ''] = pathname.split('/').filter(Boolean);

  if (first === 'popout' && second && third === 'chat') {
    return { kind: 'popout', channelSlug: second };
  }

  if (first === 'events') {
    const channelSlug = search ? (new URLSearchParams(search).get('c')?.trim() ?? '') : '';
    return second && channelSlug ? { kind: 'event', channelSlug, eventId: second } : unknownRoute;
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

  const clipId = search ? new URLSearchParams(search).get('clip') : null;
  if (first && clipId) {
    return { kind: 'clip', channelSlug: first, clipId };
  }

  if (!ignoredRoutes.has(first)) {
    return { kind: 'channel', channelSlug: first };
  }

  return unknownRoute;
}

export function getKickRouteKey(route: KickRoute): string {
  if (route.kind === 'vod') return `vod:${route.videoId}`;
  if (route.kind === 'clip') return `clip:${route.clipId}`;
  if (route.kind === 'event') return `event:${route.eventId}:${route.channelSlug}`;
  return `${route.kind}:${route.channelSlug}`;
}

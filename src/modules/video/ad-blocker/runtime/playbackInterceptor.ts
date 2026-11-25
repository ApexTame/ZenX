import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { getChannel } from '~/lib/Kick/getChannel';
import { replaceResponseBody } from '~/lib/response';
import { createLiveAdSource } from '../core/liveSource';
import { normalizeChannelSlug } from '../core/preferences';
import { createVodAdSource, inspectVodAdSegments } from '../core/vodSource';
import type { AdBlockerPolicy, BlockedAdSegment } from '../core/types';

export interface PlaybackInterceptorOptions {
  policy: (channel: string) => AdBlockerPolicy;
  signal: () => AbortSignal;
  onSegments: (kind: 'live' | 'vod', channel: string, segments: BlockedAdSegment[]) => void;
}

const AdSdkKeys = ['ima_sdk', 'google_ads_sdk', 'pal_sdk'] as const;
const PlaybackRewriteTimeoutMs = 4_500;
const VodSegmentInspectTimeoutMs = 5_000;

function isKickPlaybackEndpoint(url: URL): boolean {
  return /^(?:web\.)?kick\.com$/u.test(url.hostname) && /^\/api\/v\d+\/stream\/[^/]+\/playback\/?$/u.test(url.pathname);
}

function disableAdSdks(
  payload: Record<string, unknown>,
  playback: Record<string, unknown>,
  session: Record<string, unknown>,
): void {
  const player = asRecord(payload.video_player);
  for (const name of AdSdkKeys) {
    const sdk = asRecord(player?.[name]);
    if (!sdk) continue;
    sdk.initiate_sdk = false;
    sdk.sdk_available = false;
  }
  playback.imasdk = '';
  session.auto_ads_enabled = false;
}

function raceWithAbort(task: () => Promise<Response>, fallback: Response, signal: AbortSignal): Promise<Response> {
  if (signal.aborted) return Promise.resolve(fallback);

  return new Promise<Response>((resolve) => {
    const finish = (result: Response): void => {
      signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    const onAbort = (): void => finish(fallback);

    signal.addEventListener('abort', onAbort, { once: true });
    task().then(finish, () => finish(fallback));
  });
}

export function installPlaybackInterceptor(page: Window, options: PlaybackInterceptorOptions): void {
  const nativeFetch = page.fetch.bind(page);
  const resolveLiveSource = createLiveAdSource(nativeFetch, getChannel);
  const resolveVodSource = createVodAdSource(nativeFetch);

  page.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), page.location.href);
    const route = getKickRoute(page.location.pathname, page.location.search, page.location.hostname);
    const routePolicy = options.policy(route.channelSlug);

    if (!isKickPlaybackEndpoint(url) || (!routePolicy.live && !routePolicy.vod)) {
      return nativeFetch(input, init);
    }

    const activeSignal = options.signal();
    const requestPath = page.location.pathname;
    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const rewriteSignal = AbortSignal.any([
      activeSignal,
      AbortSignal.timeout(PlaybackRewriteTimeoutMs),
      ...(callerSignal ? [callerSignal] : []),
    ]);

    // Pre-fetch the clean live master in parallel with Kick's playback request to cut rewrite latency in half.
    const routeChannel = route.channelSlug.toLowerCase();
    const prefetchedLive =
      route.kind === 'channel' && routePolicy.live && routeChannel
        ? resolveLiveSource(routeChannel, rewriteSignal)
        : null;

    const response = await nativeFetch(input, init);
    if (!response.ok || activeSignal.aborted) return response;

    const rewritePlaybackResponse = async (): Promise<Response> => {
      try {
        const envelope = asRecord(await response.clone().json());
        const payload = asRecord(envelope?.video_session) ? envelope : asRecord(envelope?.data);
        const session = asRecord(payload?.video_session);
        const playback = asRecord(payload?.playback_url);
        if (!payload || !session || !playback) return response;

        const channel = typeof session.video_series === 'string' ? normalizeChannelSlug(session.video_series) : null;
        // Never apply one channel's policy to another player's playback response.
        if (!channel || channel !== routeChannel) return response;

        const kind = session.video_stream_status;
        if (kind !== 'live' && kind !== 'vod') return response;
        if (!options.policy(channel)[kind]) return response;

        // Resolve clean media before disabling SSAI/IMA so failed lookups leave Kick's native playback intact.
        const cleanSource =
          kind === 'live'
            ? ((await (prefetchedLive ?? resolveLiveSource(channel, rewriteSignal)))?.address ?? null)
            : await resolveVodSource(
                channel,
                session,
                playback,
                route.kind === 'vod' ? route.videoId : undefined,
                rewriteSignal,
              );

        if (
          !cleanSource ||
          rewriteSignal.aborted ||
          requestPath !== page.location.pathname ||
          !options.policy(channel)[kind]
        ) {
          return response;
        }

        const originalJson = JSON.stringify(envelope);
        const previousSource = playback[kind];

        playback[kind] = cleanSource;
        if (kind === 'vod') playback.vod_session = '';
        disableAdSdks(payload, playback, session);

        const nextJson = JSON.stringify(envelope);
        if (nextJson === originalJson) return response;

        if (kind === 'vod' && typeof previousSource === 'string' && previousSource !== cleanSource) {
          // Count only confirmed ad segments present in the replaced manifest, not disabled SDK flags.
          const inspectSignal = AbortSignal.any([
            activeSignal,
            AbortSignal.timeout(VodSegmentInspectTimeoutMs),
            ...(callerSignal ? [callerSignal] : []),
          ]);
          inspectVodAdSegments(previousSource, nativeFetch, inspectSignal)
            .then((segments) => {
              if (!activeSignal.aborted && requestPath === page.location.pathname && options.policy(channel).vod) {
                options.onSegments('vod', channel, segments);
              }
            })
            .catch(() => undefined);
        }

        return replaceResponseBody(response, nextJson, 'application/json');
      } catch {
        return response;
      }
    };

    // Never allow a stalled response read or source lookup to block Kick's player startup.
    return raceWithAbort(rewritePlaybackResponse, response, rewriteSignal);
  };
}

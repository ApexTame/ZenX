import { asRecord } from '~/common/objects';
import { getKickRoute } from '~/common/kickRoute';
import { getChannel } from '~/lib/Kick/getChannel';
import { replaceResponseBody } from '~/lib/response';
import { createLiveAdSource } from './adBlockerLive';
import { createVodAdSource, getVodAdSegments } from './adBlockerVod';
import type { BlockedVodSegment } from './adBlockerVod';
import { normalizeAdBlockerChannel } from './adBlockerState';
import type { AdBlockerPolicy } from './adBlockerState';

interface PlaybackOptions {
  policy: (channel: string) => AdBlockerPolicy;
  signal: () => AbortSignal;
  onSegments: (kind: 'live' | 'vod', channel: string, segments: BlockedVodSegment[]) => void;
}

export function interceptAdPlayback(page: Window, options: PlaybackOptions): void {
  const request = page.fetch.bind(page);
  const liveSource = createLiveAdSource(request, getChannel);
  const vodSource = createVodAdSource(request);
  page.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), page.location.href);
    const route = getKickRoute(page.location.pathname, page.location.search, page.location.hostname);
    const policy = options.policy(route.channelSlug);
    if (
      !/^(?:web\.)?kick\.com$/u.test(url.hostname) ||
      !/^\/api\/v\d+\/stream\/[^/]+\/playback\/?$/u.test(url.pathname) ||
      (!policy.live && !policy.vod)
    )
      return request(input, init);

    const active = options.signal();
    const path = page.location.pathname;
    const response = await request(input, init);
    if (!response.ok || active.aborted) return response;
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = AbortSignal.any([active, AbortSignal.timeout(2500), ...(caller ? [caller] : [])]);
    const rewrite = async (): Promise<Response> => {
      try {
        const envelope = asRecord(await response.clone().json());
        const payload = asRecord(envelope?.video_session) ? envelope : asRecord(envelope?.data);
        const session = asRecord(payload?.video_session);
        const playback = asRecord(payload?.playback_url);
        if (!payload || !session || !playback) return response;
        const channel =
          typeof session.video_series === 'string' ? normalizeAdBlockerChannel(session.video_series) : null;
        // Never apply one channel's policy to another player's playback response.
        if (!channel || channel !== route.channelSlug.toLowerCase()) return response;
        const status = session.video_stream_status;
        if (status !== 'live' && status !== 'vod') return response;
        const kind = status;
        if (!options.policy(channel)[kind]) return response;

        // Resolve content before disabling SSAI/IMA. Failed lookups leave playback intact.
        let source: string | null;
        try {
          source =
            kind === 'live'
              ? ((await liveSource(channel, signal))?.address ?? null)
              : await vodSource(channel, session, playback, route.kind === 'vod' ? route.videoId : undefined, signal);
        } catch {
          return response;
        }
        if (!source || signal.aborted || path !== page.location.pathname || !options.policy(channel)[kind])
          return response;
        const original = JSON.stringify(envelope);
        const previous = playback[kind];
        playback[kind] = source;
        if (kind === 'vod') playback.vod_session = '';
        const player = asRecord(payload.video_player);
        for (const name of ['ima_sdk', 'google_ads_sdk', 'pal_sdk']) {
          const sdk = asRecord(player?.[name]);
          if (sdk) {
            sdk.initiate_sdk = false;
            sdk.sdk_available = false;
          }
        }
        playback.imasdk = '';
        session.auto_ads_enabled = false;
        const body = JSON.stringify(envelope);
        if (body === original) return response;
        if (kind === 'vod' && typeof previous === 'string' && previous !== source) {
          // Count identified media only; disabling an SDK or an empty placement is not an ad served.
          void getVodAdSegments(
            previous,
            request,
            AbortSignal.any([active, AbortSignal.timeout(5000), ...(caller ? [caller] : [])]),
          )
            .then((segments) => {
              if (!active.aborted && path === page.location.pathname && options.policy(channel).vod)
                options.onSegments('vod', channel, segments);
            })
            .catch(() => {});
        }
        return replaceResponseBody(response, body, 'application/json');
      } catch {
        return response;
      }
    };
    // A stalled response body or content lookup must not hold Kick's player startup.
    return new Promise<Response>((resolve) => {
      const finish = (value: Response): void => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      };
      const abort = (): void => finish(response);
      if (signal.aborted) return finish(response);
      signal.addEventListener('abort', abort, { once: true });
      void rewrite().then(finish, () => finish(response));
    });
  };
}

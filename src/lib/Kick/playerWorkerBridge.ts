import type { BlockedVodSegment } from '~/modules/ad-blocker/adBlockerVod';

export const controlMessage = '__zenx_player_worker__';

export interface PlayerWorkerSettings {
  autoMaxQuality: boolean;
  blockVodAds: boolean;
  whitelist: string[];
  channel: string;
}

export interface AdBlockReport {
  name: string;
  kind: 'vod';
  channel: string;
  segments: BlockedVodSegment[];
}

// Serialized into IVS workers. Helpers are passed explicitly rather than imported there.
export function runPlayerWorkerBridge(
  entry: string,
  initial: PlayerWorkerSettings,
  protocol: string,
  domains: string[],
  rewriteAds: (
    body: string,
    source: string,
    domains: string[],
    preserveTimeline: boolean,
  ) => {
    playlist: string;
    segments: BlockedVodSegment[];
  },
  rewriteQuality: (body: string) => string,
  replaceBody: (response: Response, body: string, contentType: string) => Response,
  loadEntry: (source: string) => void | Promise<unknown>,
): void {
  const transport = self as unknown as { postMessage: (message: AdBlockReport) => void };
  const nativeFetch = self.fetch.bind(self);
  const state = { settings: initial, revision: 0, ready: false };
  const backlog: MessageEventInit[] = [];
  const reported = new Set<string>();
  const separateAudio = new Set<string>();
  const mediaPath = (address: string, base: string): string => {
    const url = new URL(address, base);
    return `${url.origin}${url.pathname}`;
  };
  const trackAudio = (body: string, base: string): void => {
    if (!/#EXT-X-MEDIA:[^\n]*\bTYPE=AUDIO\b|#EXT-X-STREAM-INF:[^\n]*\bAUDIO=/u.test(body)) return;
    for (const line of body.split('\n')) {
      const text = line.trim();
      const references = text.startsWith('#')
        ? [...text.matchAll(/URI="([^"]+)"/gu)].map((match) => match[1])
        : text
          ? [text]
          : [];
      for (const reference of references) {
        separateAudio.add(mediaPath(reference, base));
        if (separateAudio.size > 256) separateAudio.delete(separateAudio.values().next().value!);
      }
    }
  };

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const { settings, revision } = state;
    if (!settings.blockVodAds && !settings.autoMaxQuality) return nativeFetch(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), entry);
    const response = await nativeFetch(input instanceof Request ? input : url.href, init);
    if (!response.ok || !/\.m3u8$/iu.test(url.pathname)) return response;
    try {
      const body = await response.clone().text();
      const source = response.url || url.href;
      trackAudio(body, source);
      const blocked =
        settings.blockVodAds &&
        !settings.whitelist.includes(settings.channel) &&
        (/^production-kick-vod[.-]/u.test(url.hostname) ||
          (url.hostname === 'web.kick.com' && url.pathname === '/api/v1/stream/manifest.m3u8'));
      const result = blocked
        ? rewriteAds(
            body,
            source,
            domains,
            separateAudio.has(mediaPath(url.href, entry)) || separateAudio.has(mediaPath(source, entry)),
          )
        : { playlist: body, segments: [] };
      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      if (signal?.aborted || revision !== state.revision) return response;
      const playlist = settings.autoMaxQuality ? rewriteQuality(result.playlist) : result.playlist;
      if (playlist === body) return response;
      const replacement = replaceBody(response, playlist, 'application/vnd.apple.mpegurl');
      const segments = result.segments.filter(({ id }) => !reported.has(id));
      if (segments.length) {
        for (const { id } of segments) {
          reported.add(id);
          if (reported.size > 4096) reported.delete(reported.values().next().value!);
        }
        transport.postMessage({ name: protocol, kind: 'vod', channel: settings.channel, segments });
      }
      return replacement;
    } catch {
      return response;
    }
  };

  self.addEventListener('message', (event: MessageEvent<unknown>) => {
    const message = event.data as { name?: string; settings?: PlayerWorkerSettings } | null;
    if (message?.name === protocol) {
      event.stopImmediatePropagation();
      const next = message.settings;
      if (
        !next ||
        typeof next !== 'object' ||
        typeof next.autoMaxQuality !== 'boolean' ||
        typeof next.blockVodAds !== 'boolean' ||
        typeof next.channel !== 'string' ||
        next.channel.length > 100 ||
        !Array.isArray(next.whitelist) ||
        next.whitelist.length > 100 ||
        !next.whitelist.every((channel) => typeof channel === 'string' && /^[a-z0-9_-]{1,100}$/u.test(channel))
      )
        return;
      state.settings = next;
      state.revision++;
      return;
    }
    if (!state.ready) {
      event.stopImmediatePropagation();
      backlog.push({ data: event.data, origin: event.origin, lastEventId: event.lastEventId, ports: [...event.ports] });
    }
  });
  void Promise.resolve()
    .then(() => loadEntry(entry))
    .then(() => {
      state.ready = true;
      for (const message of backlog.splice(0)) self.dispatchEvent(new MessageEvent('message', message));
    })
    .catch((error: unknown) => {
      backlog.splice(0).forEach((message) => message.ports?.forEach((port) => port.close()));
      setTimeout(() => {
        throw error;
      });
    });
}

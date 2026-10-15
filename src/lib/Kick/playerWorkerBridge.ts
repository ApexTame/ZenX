export const controlMessage = '__zenx_player_worker__';

export interface PlayerWorkerSettings {
  autoMaxQuality: boolean;
  blockAds: boolean;
  blockAdBreaks: boolean;
  channel: string;
}

export interface AdBlockReport {
  name: string;
  adBlock: 'stitched-segments';
  source: string;
  channel: string;
  segments: { id: string; duration: number }[];
}

export interface ChannelPlaybackMessage {
  name: string;
  type: 'channel-playback-request' | 'channel-playback-response';
  requestId: number;
  channel: string;
  playbackUrl?: string | null;
}

// Serialized as a complete worker entry point. Runtime helpers are explicit arguments.
export function runPlayerWorkerBridge(
  entry: string,
  initial: PlayerWorkerSettings,
  protocol: string,
  domains: string[],
  rewriteAds: (
    body: string,
    url: string,
    domains: string[],
    preserveTimeline?: boolean,
  ) => { playlist: string; segments: AdBlockReport['segments'] },
  rewriteQuality: (body: string) => string,
  replaceBody: (response: Response, body: string, contentType: string) => Response,
  loadEntry: (url: string) => void | Promise<unknown>,
): void {
  const transport = self as unknown as {
    postMessage: (message: ChannelPlaybackMessage | AdBlockReport) => void;
  };
  const fetchOriginal = self.fetch.bind(self);
  const status = { settings: initial, revision: 0, ready: false, request: 0 };
  const backlog: MessageEventInit[] = [];
  const cache = new Map<string, { body: string | null; expires: number }>();
  const jobs = new Map<string, { controller: AbortController; result: Promise<string | null> }>();
  const replies = new Map<number, { channel: string; finish: (url: string | null) => void }>();
  const reported = new Set<string>();
  const separateAudio = new Set<string>();
  const mediaPath = (value: string, base: string): string => {
    const url = new URL(value, base);
    return `${url.origin}${url.pathname}`;
  };
  const trackAudioRenditions = (body: string, base: string): void => {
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
  const channelFrom = (url: URL): string => {
    try {
      const encoded = url.searchParams.get('token')?.split('.')[1];
      if (!encoded) return '';
      const base64 = encoded.replace(/-/gu, '+').replace(/_/gu, '/');
      const token = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as {
        'aws:ads-player-params'?: { urlPath?: unknown };
      };
      const path = token['aws:ads-player-params']?.urlPath;
      return typeof path === 'string'
        ? (new URL(decodeURIComponent(path), 'https://kick.com').pathname.split('/').filter(Boolean)[0] ?? '')
        : '';
    } catch {
      return '';
    }
  };
  const locateSource = (channel: string, signal: AbortSignal): Promise<string | null> =>
    new Promise((resolve) => {
      const id = ++status.request;
      const finish = (source: string | null): void => {
        signal.removeEventListener('abort', cancel);
        replies.delete(id);
        resolve(source);
      };
      const cancel = (): void => finish(null);
      if (signal.aborted) return finish(null);
      replies.set(id, { channel, finish });
      signal.addEventListener('abort', cancel, { once: true });
      transport.postMessage({ name: protocol, type: 'channel-playback-request', requestId: id, channel });
    });
  const cleanMaster = (channel: string): Promise<string | null> => {
    if (!/^[a-z0-9_-]{1,100}$/iu.test(channel)) return Promise.resolve(null);
    const saved = cache.get(channel);
    if (saved && saved.expires > Date.now()) return Promise.resolve(saved.body);
    const pending = jobs.get(channel);
    if (pending) return pending.result;
    const controller = new AbortController();
    const generation = status.revision;
    const deadline = setTimeout(() => controller.abort(), 3000);
    const result = (async (): Promise<string | null> => {
      const address = await locateSource(channel, controller.signal);
      if (!address || controller.signal.aborted) return null;
      const source = new URL(address);
      if (source.protocol !== 'https:' || !/(?:^|\.)(?:kick\.com|live-video\.net)$/u.test(source.hostname)) return null;
      const response = await fetchOriginal(source.href, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) return null;
      const body = await response.text();
      if (!body.startsWith('#EXTM3U') || !body.includes('#EXT-X-STREAM-INF:')) return null;
      return body
        .replace(/\r\n?/gu, '\n')
        .split('\n')
        .map((line) => {
          const text = line.trim();
          if (!text) return line;
          const base = response.url || source.href;
          return text.startsWith('#')
            ? line.replace(/URI="([^"]+)"/gu, (_, value: string) => `URI="${new URL(value, base).href}"`)
            : new URL(text, base).href;
        })
        .join('\n');
    })()
      .catch(() => null)
      .then((body) => {
        if (controller.signal.aborted) body = null;
        // Failed lookups get a brief backoff, not another delay for every master request.
        if (generation === status.revision) {
          cache.delete(channel);
          cache.set(channel, { body, expires: Date.now() + (body ? 30_000 : 5000) });
          if (cache.size > 8) cache.delete(cache.keys().next().value!);
        }
        return body;
      })
      .finally(() => {
        clearTimeout(deadline);
        if (jobs.get(channel)?.controller === controller) jobs.delete(channel);
      });
    jobs.set(channel, { controller, result });
    return result;
  };
  const waitForMaster = (result: Promise<string | null>, signal?: AbortSignal): Promise<string | null> =>
    new Promise((resolve) => {
      const finish = (body: string | null): void => {
        signal?.removeEventListener('abort', cancel);
        resolve(body);
      };
      const cancel = (): void => finish(null);
      if (signal?.aborted) return finish(null);
      signal?.addEventListener('abort', cancel, { once: true });
      void result.then(finish, () => finish(null));
    });

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const settings = status.settings;
    if (!settings.blockAds && !settings.blockAdBreaks && !settings.autoMaxQuality) return fetchOriginal(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), entry);
    const response = await fetchOriginal(input instanceof Request ? input : url.href, init);
    if (!response.ok || !/\.m3u8$/iu.test(url.pathname)) return response;
    const revision = status.revision;
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    try {
      const original = await response.clone().text();
      const channel = channelFrom(url) || settings.channel;
      const transformed = { playlist: original, segments: [] as AdBlockReport['segments'] };
      if (
        (settings.blockAds || settings.blockAdBreaks) &&
        /(?:^|\.)live-video\.net$/u.test(url.hostname) &&
        original.includes('#EXT-X-STREAM-INF:')
      ) {
        transformed.playlist = (await waitForMaster(cleanMaster(channel), signal ?? undefined)) ?? original;
      } else if (
        settings.blockAds &&
        (/^production-kick-vod[.-]/u.test(url.hostname) ||
          (url.hostname === 'web.kick.com' && url.pathname === '/api/v1/stream/manifest.m3u8'))
      ) {
        Object.assign(
          transformed,
          rewriteAds(
            original,
            response.url || url.href,
            domains,
            separateAudio.has(mediaPath(url.href, entry)) ||
              separateAudio.has(mediaPath(response.url || url.href, entry)),
          ),
        );
      }
      if (signal?.aborted || revision !== status.revision || settings !== status.settings) return response;
      trackAudioRenditions(transformed.playlist, response.url || url.href);
      const body = settings.autoMaxQuality ? rewriteQuality(transformed.playlist) : transformed.playlist;
      if (body === original) return response;
      const replacement = replaceBody(response, body, 'application/vnd.apple.mpegurl');
      const fresh = transformed.segments.filter(({ id }) => !reported.has(id));
      if (settings.blockAds && fresh.length) {
        fresh.forEach(({ id }) => {
          reported.add(id);
          if (reported.size > 4096) reported.delete(reported.values().next().value!);
        });
        transport.postMessage({
          name: protocol,
          adBlock: 'stitched-segments',
          source: url.hostname,
          channel,
          segments: fresh,
        });
      }
      return replacement;
    } catch {
      return response;
    }
  };

  self.addEventListener('message', (event: MessageEvent<unknown>) => {
    const message = event.data as Partial<ChannelPlaybackMessage> & { settings?: PlayerWorkerSettings };
    if (message?.name === protocol) {
      event.stopImmediatePropagation();
      if (message.type === 'channel-playback-response' && typeof message.requestId === 'number') {
        const pending = replies.get(message.requestId);
        if (pending && pending.channel === message.channel)
          pending.finish(typeof message.playbackUrl === 'string' ? message.playbackUrl : null);
      } else if (message.settings) {
        const next = message.settings;
        if (
          typeof next !== 'object' ||
          typeof next.blockAds !== 'boolean' ||
          typeof next.blockAdBreaks !== 'boolean' ||
          typeof next.autoMaxQuality !== 'boolean' ||
          typeof next.channel !== 'string' ||
          next.channel.length > 100
        )
          return;
        if (
          next.blockAds !== status.settings.blockAds ||
          next.blockAdBreaks !== status.settings.blockAdBreaks ||
          next.autoMaxQuality !== status.settings.autoMaxQuality ||
          next.channel !== status.settings.channel
        ) {
          status.revision += 1;
          jobs.forEach(({ controller }) => controller.abort());
          jobs.clear();
          if (next.channel !== status.settings.channel) separateAudio.clear();
          status.settings = next;
        }
      }
      return;
    }
    if (!status.ready) {
      event.stopImmediatePropagation();
      backlog.push({ data: event.data, origin: event.origin, lastEventId: event.lastEventId, ports: [...event.ports] });
    }
  });
  const boot = async (): Promise<void> => {
    await loadEntry(entry);
    status.ready = true;
    for (const message of backlog.splice(0)) self.dispatchEvent(new MessageEvent('message', message));
  };
  void boot().catch((error: unknown) => {
    backlog.splice(0).forEach((message) => message.ports?.forEach((port) => port.close()));
    setTimeout(() => {
      throw error;
    });
  });
}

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
}

export interface ChannelPlaybackMessage {
  name: string;
  type: 'channel-playback-request' | 'channel-playback-response';
  channel: string;
  playbackUrl?: string | null;
}

// Serialized into the worker: runtime dependencies must be local or passed as arguments.
export function runPlayerWorkerBridge(
  originalWorkerUrl: string,
  rewriteQuality: (playlist: string) => string,
  initialSettings: PlayerWorkerSettings,
  messageName: string,
  timeout: number,
): void {
  const workerOrigin = new URL(originalWorkerUrl).origin;
  const nativeFetch = self.fetch.bind(self);
  const queuedMessages: MessageEventInit[] = [];
  const masterCache = new Map<string, { playlist: string; storedAt: number }>();
  const masterRequests = new Map<string, Promise<string | null>>();
  const playbackRequests = new Map<string, (url: string | null) => void>();
  const reportedSegments = new Map<string, Set<string>>();
  let settings = initialSettings;
  let started = false;

  const reportBlock = (sourceUrl: string, channel: string): void => {
    const source = new URL(sourceUrl).hostname;
    (self as unknown as { postMessage: (message: AdBlockReport) => void }).postMessage({
      name: messageName,
      adBlock: 'stitched-segments',
      source,
      channel,
    });
  };

  const getUrl = (input: RequestInfo | URL): string => {
    if (typeof input === 'string') return new URL(input, workerOrigin).href;
    if (input instanceof Request) return new URL(input.url, workerOrigin).href;
    return input.href;
  };
  const getInput = (input: RequestInfo | URL): RequestInfo | URL => {
    if (typeof input === 'string') return getUrl(input);
    if (!(input instanceof Request)) return input;
    const url = getUrl(input);
    return url === input.url ? input : new Request(url, input);
  };
  const getChannelFromToken = (url: string): string => {
    try {
      const token = new URL(url).searchParams.get('token');
      const payload = token?.split('.')[1];
      if (!payload) return '';
      const base64 = payload
        .replace(/-/gu, '+')
        .replace(/_/gu, '/')
        .padEnd(Math.ceil(payload.length / 4) * 4, '=');
      const decoded = JSON.parse(atob(base64)) as Record<string, unknown>;
      const playerParameters = decoded['aws:ads-player-params'] as Record<string, unknown> | undefined;
      const path = playerParameters?.urlPath;
      return typeof path === 'string' ? (decodeURIComponent(path).split('/').filter(Boolean)[0] ?? '') : '';
    } catch {
      return '';
    }
  };
  const makePlaylistResponse = (response: Response, playlist: string): Response => {
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.set('content-type', 'application/vnd.apple.mpegurl');
    return new Response(playlist, { status: response.status, statusText: response.statusText, headers });
  };
  const absolutizePlaylist = (playlist: string, sourceUrl: string): string =>
    playlist
      .split('\n')
      .map((line): string => {
        if (!line) return line;
        if (line.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/gu, (match, uri: string): string => {
            try {
              return `URI="${new URL(uri, sourceUrl).href}"`;
            } catch {
              return match;
            }
          });
        }
        try {
          return new URL(line, sourceUrl).href;
        } catch {
          return line;
        }
      })
      .join('\n');
  const getPlaybackUrl = (channel: string): Promise<string | null> =>
    new Promise((resolve) => {
      playbackRequests.set(channel, resolve);
      (self as unknown as { postMessage: (message: ChannelPlaybackMessage) => void }).postMessage({
        name: messageName,
        type: 'channel-playback-request',
        channel,
      });
    });
  const getDirectMaster = async (channel: string): Promise<string | null> => {
    if (!channel) return null;
    const cached = masterCache.get(channel);
    if (cached && Date.now() - cached.storedAt < 30_000) return cached.playlist;
    const pending = masterRequests.get(channel);
    if (pending) return pending;

    const request = (async (): Promise<string | null> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const playbackUrl = await getPlaybackUrl(channel);
          if (playbackUrl) {
            const manifestResponse = await nativeFetch(playbackUrl, { cache: 'no-store' });
            if (manifestResponse.ok) {
              const playlist = await manifestResponse.text();
              if (playlist.includes('#EXT-X-STREAM-INF')) {
                const absolutePlaylist = absolutizePlaylist(playlist, manifestResponse.url || playbackUrl);
                masterCache.set(channel, { playlist: absolutePlaylist, storedAt: Date.now() });
                return absolutePlaylist;
              }
            }
          }
        } catch {
          // Retry once before allowing the original playback source.
        }
        if (attempt === 0) await new Promise<void>((resolve) => setTimeout(resolve, 200));
      }
      return null;
    })().finally((): void => {
      masterRequests.delete(channel);
    });

    masterRequests.set(channel, request);
    return request;
  };
  const removeStitchedSegments = (playlist: string, sourceUrl: string, channel: string): string => {
    if (!playlist.includes('#EXTINF')) return playlist;
    const output: string[] = [];
    let pending: string[] = [];
    let keptSegments = 0;
    let removedSegments = 0;
    const removedUrls = new Set<string>();

    const flushPending = (): void => {
      const lines = keptSegments ? pending : pending.filter((line) => line.trim() !== '#EXT-X-DISCONTINUITY');
      output.push(...lines);
      pending = [];
    };

    for (const line of playlist.split('\n')) {
      const value = line.trim();
      if (!value) continue;
      if (value.startsWith('#')) {
        if (
          value.startsWith('#EXTINF') ||
          value.startsWith('#EXT-X-BYTERANGE') ||
          value.startsWith('#EXT-X-PROGRAM-DATE-TIME') ||
          value === '#EXT-X-DISCONTINUITY'
        ) {
          pending.push(line);
        } else {
          flushPending();
          output.push(line);
        }
        continue;
      }

      const segment = ((): URL | null => {
        try {
          return new URL(value, sourceUrl);
        } catch {
          return null;
        }
      })();

      if (segment?.hostname.endsWith('.kick.com')) {
        flushPending();
        output.push(line);
        keptSegments += 1;
      } else {
        pending = [];
        removedSegments += 1;
        if (segment) removedUrls.add(`${segment.hostname}${segment.pathname}`);
      }
    }

    flushPending();
    if (!removedSegments || !keptSegments) return playlist;
    const source = new URL(sourceUrl);
    const key = `${channel}:${source.hostname}${source.pathname}`;
    const previous = reportedSegments.get(key);
    // Refreshed manifests may still contain the same break. Remember each
    // manifest's current segments rather than renewing the notice on every fetch.
    const hasNewSegments = [...removedUrls].some((url) => !previous?.has(url));
    reportedSegments.delete(key);
    reportedSegments.set(key, removedUrls);
    if (reportedSegments.size > 32) reportedSegments.delete(reportedSegments.keys().next().value!);
    if (hasNewSegments) reportBlock(sourceUrl, channel);
    return `${output.join('\n')}\n`;
  };

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = getUrl(input);
    const channel = settings.channel;
    const response = await nativeFetch(getInput(input), init);
    if (!/\.m3u8(?:[?#]|$)/iu.test(url)) return response;

    try {
      const original = await response.clone().text();
      let playlist = original;
      if (settings.blockAds && /production-kick-vod|web\.kick\.com\/api\/v1\/stream\/manifest\.m3u8/iu.test(url)) {
        playlist = removeStitchedSegments(playlist, response.url || url, channel);
      } else if (
        (settings.blockAds || settings.blockAdBreaks) &&
        /live-video\.net/iu.test(url) &&
        playlist.includes('#EXT-X-STREAM-INF')
      ) {
        playlist = (await getDirectMaster(getChannelFromToken(url) || settings.channel)) ?? playlist;
      }

      if (settings.autoMaxQuality) playlist = rewriteQuality(playlist);
      return playlist === original ? response : makePlaylistResponse(response, playlist);
    } catch {
      return response;
    }
  };

  const startWorker = (): void => {
    if (started) return;
    started = true;
    clearTimeout(startTimer);
    (self as unknown as { importScripts: (url: string) => void }).importScripts(originalWorkerUrl);
    queuedMessages.splice(0).forEach((message) => self.dispatchEvent(new MessageEvent('message', message)));
  };
  const startTimer = setTimeout(startWorker, timeout);

  self.addEventListener('message', (event: MessageEvent): void => {
    const message = event.data as (ChannelPlaybackMessage & { settings?: PlayerWorkerSettings }) | null;
    if (message?.name === messageName && message.type === 'channel-playback-response') {
      event.stopImmediatePropagation();
      playbackRequests.get(message.channel)?.(message.playbackUrl ?? null);
      playbackRequests.delete(message.channel);
      return;
    }
    if (message?.name === messageName && message.settings) {
      event.stopImmediatePropagation();
      settings = message.settings;
      if ((settings.blockAds || settings.blockAdBreaks) && settings.channel) void getDirectMaster(settings.channel);
      startWorker();
      return;
    }
    if (started) return;
    event.stopImmediatePropagation();
    queuedMessages.push({
      data: event.data,
      origin: event.origin,
      lastEventId: event.lastEventId,
      ports: [...event.ports],
    });
  });
}

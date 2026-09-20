import { keepHighestQualityVariant } from '~/common/hls';
import { readAdBlockerState } from '~/common/adBlockerState';

const ivsWorkerPattern = /(?:amazon[-.]ivs|ivs[^/]*worker|worker[^/]*ivs)/iu;
const controlMessage = '__zenx_player_worker__';
const startupTimeout = 1500;

interface PlayerWorkerSettings {
  autoMaxQuality: boolean;
  blockAds: boolean;
  channel: string;
}

export interface KickPlayerWorkerController {
  setAdBlockEnabled: (enabled: boolean) => void;
  setAutoMaxQuality: (enabled: boolean) => void;
}

interface WorkerWindow extends Window {
  Worker: typeof Worker;
}

function runPlayerWorkerBridge(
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
  let settings = initialSettings;
  let started = false;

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
  const getDirectMaster = async (channel: string): Promise<string | null> => {
    if (!channel) return null;
    const cached = masterCache.get(channel);
    if (cached && Date.now() - cached.storedAt < 30_000) return cached.playlist;
    const pending = masterRequests.get(channel);
    if (pending) return pending;

    const request = (async (): Promise<string | null> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const channelResponse = await nativeFetch(`https://kick.com/api/v2/channels/${encodeURIComponent(channel)}`, {
            cache: 'no-store',
            credentials: 'include',
          });
          if (channelResponse.ok) {
            const channelData = (await channelResponse.json()) as { playback_url?: unknown };
            if (typeof channelData.playback_url === 'string') {
              const manifestResponse = await nativeFetch(channelData.playback_url, { cache: 'no-store' });
              if (manifestResponse.ok) {
                const playlist = await manifestResponse.text();
                if (playlist.includes('#EXT-X-STREAM-INF')) {
                  const absolutePlaylist = absolutizePlaylist(
                    playlist,
                    manifestResponse.url || channelData.playback_url,
                  );
                  masterCache.set(channel, { playlist: absolutePlaylist, storedAt: Date.now() });
                  return absolutePlaylist;
                }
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
  const removeStitchedSegments = (playlist: string, sourceUrl: string): string => {
    if (!playlist.includes('#EXTINF')) return playlist;
    const output: string[] = [];
    let pending: string[] = [];
    let keptSegments = 0;
    let removedSegments = 0;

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

      const isKickSegment = ((): boolean => {
        try {
          return new URL(value, sourceUrl).hostname.endsWith('.kick.com');
        } catch {
          return false;
        }
      })();

      if (isKickSegment) {
        flushPending();
        output.push(line);
        keptSegments += 1;
      } else {
        pending = [];
        removedSegments += 1;
      }
    }

    flushPending();
    return removedSegments && keptSegments ? `${output.join('\n')}\n` : playlist;
  };

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = getUrl(input);
    const response = await nativeFetch(getInput(input), init);
    if (!/\.m3u8(?:[?#]|$)/iu.test(url)) return response;

    try {
      const original = await response.clone().text();
      let playlist = original;
      if (settings.blockAds) {
        if (/production-kick-vod|web\.kick\.com\/api\/v1\/stream\/manifest\.m3u8/iu.test(url)) {
          playlist = removeStitchedSegments(playlist, response.url || url);
        } else if (/live-video\.net/iu.test(url) && playlist.includes('#EXT-X-STREAM-INF')) {
          playlist = (await getDirectMaster(getChannelFromToken(url) || settings.channel)) ?? playlist;
        }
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
    const message = event.data as { name?: unknown; settings?: PlayerWorkerSettings } | null;
    if (message?.name === messageName && message.settings) {
      event.stopImmediatePropagation();
      settings = message.settings;
      if (settings.blockAds && settings.channel) void getDirectMaster(settings.channel);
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

function createBridgeUrl(workerUrl: string, settings: PlayerWorkerSettings): string {
  const source = `(${runPlayerWorkerBridge.toString()})(${JSON.stringify(workerUrl)}, ${keepHighestQualityVariant.toString()}, ${JSON.stringify(settings)}, ${JSON.stringify(controlMessage)}, ${startupTimeout});`;
  return URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
}

const controllers = new WeakMap<Window, KickPlayerWorkerController>();

export function getKickPlayerWorkerController(windowTarget: Window): KickPlayerWorkerController {
  const existing = controllers.get(windowTarget);
  if (existing) return existing;

  const pageWindow = windowTarget as WorkerWindow;
  const NativeWorker = pageWindow.Worker;
  const workers = new Set<Worker>();
  const settings: PlayerWorkerSettings = {
    autoMaxQuality: false,
    blockAds: readAdBlockerState(windowTarget.localStorage),
    channel: '',
  };

  const updateChannel = (): void => {
    settings.channel = windowTarget.location.pathname.split('/').filter(Boolean)[0] ?? '';
  };
  const synchronize = (): void => {
    updateChannel();
    workers.forEach((worker) => worker.postMessage({ name: controlMessage, settings: { ...settings } }));
  };

  const ZenXWorker = class extends NativeWorker {
    constructor(scriptUrl: string | URL, options?: WorkerOptions) {
      const absoluteUrl = new URL(String(scriptUrl), windowTarget.location.href).href;
      if (!ivsWorkerPattern.test(absoluteUrl)) {
        super(scriptUrl, options);
        return;
      }

      updateChannel();
      const bridgeUrl = createBridgeUrl(absoluteUrl, { ...settings });
      super(bridgeUrl, options);
      windowTarget.setTimeout((): void => URL.revokeObjectURL(bridgeUrl));
      workers.add(this);
      this.addEventListener('error', () => workers.delete(this), { once: true });
      this.postMessage({ name: controlMessage, settings: { ...settings } });
    }

    override terminate(): void {
      workers.delete(this);
      super.terminate();
    }
  };

  pageWindow.Worker = ZenXWorker;
  const controller: KickPlayerWorkerController = {
    setAdBlockEnabled(enabled): void {
      settings.blockAds = enabled;
      synchronize();
    },
    setAutoMaxQuality(enabled): void {
      settings.autoMaxQuality = enabled;
      synchronize();
    },
  };
  controllers.set(windowTarget, controller);
  return controller;
}

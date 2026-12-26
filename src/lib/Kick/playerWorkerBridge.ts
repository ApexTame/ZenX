import type { getChannel } from '~/lib/Kick/getChannel';
import type { createLiveAdSource } from '~/modules/video/ad-blocker/core/liveSource';
import type { PlaylistRewriteResult } from '~/modules/video/ad-blocker/core/playlist';
import type { BlockedAdSegment } from '~/modules/video/ad-blocker/core/types';

export const controlMessage = '__zenx_player_worker__';

export interface PlayerWorkerSettings {
  autoMaxQuality: boolean;
  blockLiveAds: boolean;
  blockVodAds: boolean;
  liveChannel: string;
  whitelist: string[];
  channel: string;
  path: string;
}

export interface AdBlockReport {
  name: string;
  kind: 'live' | 'vod';
  channel: string;
  path: string;
  segments: BlockedAdSegment[];
}

// Serialized into Kick's IVS worker via `.toString()`. Every helper must be passed as an argument, never imported.
export function runPlayerWorkerBridge(
  entry: string,
  initial: PlayerWorkerSettings,
  protocol: string,
  adDomains: string[],
  rewriteAds: (body: string, source: string, domains: string[], preserveTimeline: boolean) => PlaylistRewriteResult,
  rewriteQuality: (body: string) => string,
  replaceBody: (response: Response, body: string, contentType: string) => Response,
  createLiveSource: typeof createLiveAdSource,
  loadChannel: typeof getChannel,
  loadEntry: (source: string) => void | Promise<unknown>,
): void {
  const transport = self as unknown as {
    postMessage: (message: AdBlockReport | { name: string; ready: true }) => void;
  };
  const nativeFetch = self.fetch.bind(self);
  const resolveLiveSource = createLiveSource(nativeFetch, loadChannel);

  const state = { settings: initial, revision: 0, ready: false };
  const pendingMessages: MessageEventInit[] = [];
  const reportedIds = new Set<string>();
  const separateAudioPaths = new Set<string>();
  const liveMediaPaths = new Set<string>();
  let cancellation = new AbortController();

  const normalizeMediaPath = (address: string, base: string): string => {
    const url = new URL(address, base);
    return `${url.origin}${url.pathname}`;
  };

  const addBounded = (set: Set<string>, value: string, limit: number): void => {
    set.add(value);
    if (set.size > limit) {
      const oldest = set.values().next().value;
      if (oldest !== undefined) set.delete(oldest);
    }
  };

  const collectPlaylistReferences = (body: string): string[] => {
    const references: string[] = [];
    for (const line of body.split('\n')) {
      const text = line.trim();
      if (!text) continue;
      if (text.startsWith('#')) {
        for (const match of text.matchAll(/\bURI="([^"]+)"/gu)) references.push(match[1]);
      } else {
        references.push(text);
      }
    }
    return references;
  };

  const recordSeparateAudioTracks = (body: string, base: string): void => {
    if (!/#EXT-X-MEDIA:[^\n]*\bTYPE=AUDIO\b|#EXT-X-STREAM-INF:[^\n]*\bAUDIO=/u.test(body)) return;
    for (const reference of collectPlaylistReferences(body)) {
      addBounded(separateAudioPaths, normalizeMediaPath(reference, base), 256);
    }
  };

  const isVodPlaylistUrl = (url: URL): boolean =>
    /^production-kick-vod[.-]/u.test(url.hostname) ||
    url.hostname === 'stream.kick.com' ||
    (url.hostname === 'web.kick.com' && url.pathname === '/api/v1/stream/manifest.m3u8');

  const isValidSettings = (value: unknown): value is PlayerWorkerSettings => {
    if (!value || typeof value !== 'object') return false;
    const next = value as Partial<PlayerWorkerSettings>;
    return (
      typeof next.autoMaxQuality === 'boolean' &&
      typeof next.blockLiveAds === 'boolean' &&
      typeof next.blockVodAds === 'boolean' &&
      typeof next.liveChannel === 'string' &&
      (next.liveChannel === '' || /^[a-z0-9_-]{1,100}$/u.test(next.liveChannel)) &&
      typeof next.channel === 'string' &&
      next.channel.length <= 100 &&
      typeof next.path === 'string' &&
      next.path.startsWith('/') &&
      !/[?#]/u.test(next.path) &&
      Array.isArray(next.whitelist) &&
      next.whitelist.length <= 100 &&
      next.whitelist.every((channel) => typeof channel === 'string' && /^[a-z0-9_-]{1,100}$/u.test(channel))
    );
  };

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const { settings, revision } = state;
    const activeSignal = cancellation.signal;
    const url = new URL(input instanceof Request ? input.url : String(input), entry);
    const response = await nativeFetch(input instanceof Request ? input : url.href, init);

    const anyFeatureActive = settings.blockLiveAds || settings.blockVodAds || settings.autoMaxQuality;
    if (!anyFeatureActive || !response.ok || !/\.m3u8$/iu.test(url.pathname)) {
      return response;
    }

    try {
      const body = await response.clone().text();
      const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      if (callerSignal?.aborted || revision !== state.revision) return response;
      const source = response.url || url.href;
      const whitelisted = settings.whitelist.includes(settings.channel);

      const canBlockLive =
        settings.blockLiveAds &&
        !whitelisted &&
        Boolean(settings.liveChannel) &&
        settings.liveChannel === settings.channel &&
        /(?:^|\.)live-video\.net$/u.test(url.hostname);

      let isLiveMedia = canBlockLive && liveMediaPaths.has(normalizeMediaPath(url.href, entry));
      let workingBody = body;

      if (canBlockLive && body.includes('#EXT-X-STREAM-INF:') && /#EXT-X-CUE-OUT|stitched-ad/iu.test(body)) {
        const cleanMaster = await resolveLiveSource(settings.liveChannel, activeSignal);
        if (callerSignal?.aborted || revision !== state.revision) return response;
        // Match the IVS channel path so another player's stream is never substituted.
        if (cleanMaster && new URL(cleanMaster.address).pathname === url.pathname) {
          workingBody = cleanMaster.playlist;
          isLiveMedia = true;
          for (const reference of collectPlaylistReferences(workingBody)) {
            addBounded(liveMediaPaths, normalizeMediaPath(reference, cleanMaster.address), 256);
          }
        }
      }

      recordSeparateAudioTracks(workingBody, source);

      const isVodPlaylist = settings.blockVodAds && !whitelisted && isVodPlaylistUrl(url);
      const preserveTimeline =
        separateAudioPaths.has(normalizeMediaPath(url.href, entry)) ||
        separateAudioPaths.has(normalizeMediaPath(source, entry));

      const adResult =
        isVodPlaylist || isLiveMedia
          ? rewriteAds(workingBody, source, adDomains, preserveTimeline)
          : { playlist: workingBody, segments: [] };

      const finalPlaylist = settings.autoMaxQuality ? rewriteQuality(adResult.playlist) : adResult.playlist;
      if (finalPlaylist === body) return response;

      const replacement = replaceBody(response, finalPlaylist, 'application/vnd.apple.mpegurl');
      const freshSegments = adResult.segments.filter(({ id }) => !reportedIds.has(id));

      if (freshSegments.length) {
        for (const { id } of freshSegments) addBounded(reportedIds, id, 4_096);
        transport.postMessage({
          name: protocol,
          kind: isVodPlaylist ? 'vod' : 'live',
          channel: settings.channel,
          path: settings.path,
          segments: freshSegments,
        });
      }

      return replacement;
    } catch {
      return response;
    }
  };

  self.addEventListener('message', (event: MessageEvent<unknown>) => {
    const message = event.data as { name?: string; settings?: unknown } | null;
    if (message?.name === protocol) {
      event.stopImmediatePropagation();
      if (!isValidSettings(message.settings)) return;
      const previous = state.settings;
      const next = message.settings;
      const channelChanged = previous.channel !== next.channel || previous.liveChannel !== next.liveChannel;
      if (channelChanged || (!next.liveChannel && previous.path !== next.path)) separateAudioPaths.clear();
      if (
        channelChanged ||
        previous.blockLiveAds !== next.blockLiveAds ||
        previous.whitelist.includes(previous.channel) !== next.whitelist.includes(next.channel)
      ) {
        liveMediaPaths.clear();
      }
      state.settings = next;
      state.revision += 1;
      cancellation.abort();
      cancellation = new AbortController();
      return;
    }

    if (!state.ready) {
      event.stopImmediatePropagation();
      pendingMessages.push({
        data: event.data,
        origin: event.origin,
        lastEventId: event.lastEventId,
        ports: [...event.ports],
      });
    }
  });

  Promise.resolve()
    .then(() => loadEntry(entry))
    .then(() => {
      state.ready = true;
      transport.postMessage({ name: protocol, ready: true });
      for (const message of pendingMessages.splice(0)) {
        self.dispatchEvent(new MessageEvent('message', message));
      }
    })
    .catch((error: unknown) => {
      pendingMessages.splice(0).forEach((message) => message.ports?.forEach((port) => port.close()));
      setTimeout(() => {
        throw error;
      });
    });
}

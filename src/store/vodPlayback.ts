import { asRecord } from '~/common/objects';
import { createStoreNotifier } from '~/store/changeNotifier';

export interface VodPlayback {
  videoId: string;
  channelName: string;
  title: string;
  duration: number;
  manifestUrl: string;
  language?: string | null;
}

const MaxCachedPlaybacks = 16;
const IvsBasePathPattern =
  /([0-9a-f]+\/ivs\/v1\/\d+\/[\w-]+\/\d{4}\/\d{1,2}\/\d{1,2}\/\d{1,2}\/\d{1,2}\/[\w-]+)\/media\//u;

let currentPlayback: VodPlayback | null = null;
let interceptionStarted = false;
const playbackByVideoId = new Map<string, VodPlayback>();
const notifier = createStoreNotifier();

export function extractIvsManifestUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (value.startsWith('https://') && value.includes('.m3u8')) return value;
  const match = IvsBasePathPattern.exec(value);
  if (match?.[1]) return `https://stream.kick.com/${match[1]}/media/hls/master.m3u8`;
  try {
    const url = new URL(value);
    const isKickVodHost = /^(?:stream\.kick\.com|production-kick-vod[.-][a-z0-9.-]+)$/u.test(url.hostname);
    const marker = url.pathname.indexOf('/media/thumbnails/');
    if (url.protocol === 'https:' && isKickVodHost && marker !== -1) {
      url.pathname = `${url.pathname.slice(0, marker)}/media/hls/master.m3u8`;
      url.search = '';
      url.hash = '';
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeVodPlayback(value: unknown, fallbackVideoId?: string): VodPlayback | null {
  const envelope = asRecord(value);
  const response =
    asRecord(envelope?.video_session) || asRecord(envelope?.playback_url) ? envelope : asRecord(envelope?.data);
  const playbackUrl = asRecord(response?.playback_url);
  const videoSession = asRecord(response?.video_session);
  const manifestUrl = extractIvsManifestUrl(playbackUrl?.vod) ?? extractIvsManifestUrl(playbackUrl?.thumbnail);
  const videoId =
    typeof videoSession?.video_id === 'string' && videoSession.video_id ? videoSession.video_id : fallbackVideoId;
  const channelName = typeof videoSession?.video_series === 'string' ? videoSession.video_series : '';
  const title = typeof videoSession?.video_title === 'string' ? videoSession.video_title : '';
  const duration = Number(videoSession?.video_duration ?? 0);
  const language =
    typeof videoSession?.video_language_code === 'string' && videoSession.video_language_code
      ? videoSession.video_language_code
      : null;

  if (!manifestUrl || !videoId) return null;

  return {
    videoId,
    channelName,
    title,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    manifestUrl,
    language,
  };
}

function updatePlayback(playback: VodPlayback): void {
  currentPlayback = playback;
  const key = playback.videoId.toLowerCase();
  playbackByVideoId.delete(key);
  playbackByVideoId.set(key, playback);
  if (playbackByVideoId.size > MaxCachedPlaybacks) {
    playbackByVideoId.delete(playbackByVideoId.keys().next().value!);
  }
  notifier.notify();
}

export const vodPlayback = {
  getSnapshot: (): VodPlayback | null => currentPlayback,
  getByVideoId: (videoId: string): VodPlayback | null => playbackByVideoId.get(videoId.toLowerCase()) ?? null,
  update: updatePlayback,
  subscribe: notifier.subscribe,
};

export function interceptVodPlayback(pageWindow: Pick<Window, 'fetch'> = window): void {
  if (interceptionStarted) return;
  interceptionStarted = true;
  const nativeFetch = pageWindow.fetch.bind(pageWindow);

  pageWindow.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await nativeFetch(input, init);
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : input.href;
    const match = /\/api\/v\d+\/stream\/([^/?#]+)\/playback(?:[/?#]|$)/u.exec(url);
    if (!match || !response.ok) return response;

    const urlVideoId = match[1];
    response
      .clone()
      .json()
      .then((value: unknown): void => {
        const playback = normalizeVodPlayback(value, urlVideoId);
        if (playback) updatePlayback(playback);
      })
      .catch((): void => undefined);

    return response;
  };
}

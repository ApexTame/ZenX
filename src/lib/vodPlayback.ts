import { asRecord } from '~/common/objects';

export interface VodPlayback {
  videoId: string;
  channelName: string;
  title: string;
  duration: number;
  manifestUrl: string;
}

type VodPlaybackListener = () => void;

let currentPlayback: VodPlayback | null = null;
let interceptionStarted = false;
const listeners = new Set<VodPlaybackListener>();

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof Request) return input.url;
  return input.href;
}

export function normalizeVodPlayback(value: unknown): VodPlayback | null {
  const response = asRecord(value);
  const playbackUrl = asRecord(response?.playback_url);
  const videoSession = asRecord(response?.video_session);
  const manifestUrl = playbackUrl?.vod;
  const videoId = videoSession?.video_id;
  const channelName = videoSession?.video_series;
  const title = videoSession?.video_title;
  const duration = videoSession?.video_duration;

  if (
    typeof manifestUrl !== 'string' ||
    !manifestUrl.startsWith('https://') ||
    typeof videoId !== 'string' ||
    typeof channelName !== 'string' ||
    typeof title !== 'string' ||
    typeof duration !== 'number' ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return null;
  }

  return { videoId, channelName, title, duration, manifestUrl };
}

function updatePlayback(playback: VodPlayback): void {
  currentPlayback = playback;
  listeners.forEach((listener) => listener());
}

export const vodPlayback = {
  getSnapshot: (): VodPlayback | null => currentPlayback,
  subscribe(listener: VodPlaybackListener): () => void {
    listeners.add(listener);
    return (): void => {
      listeners.delete(listener);
    };
  },
};

export function interceptVodPlayback(pageWindow: Pick<Window, 'fetch'> = window): void {
  if (interceptionStarted) return;
  interceptionStarted = true;
  const nativeFetch = pageWindow.fetch.bind(pageWindow);

  pageWindow.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await nativeFetch(input, init);
    const url = getRequestUrl(input);
    if (!/\/api\/v1\/stream\/[^/]+\/playback(?:[?#]|$)/u.test(url) || !response.ok) return response;

    void response
      .clone()
      .json()
      .then((value: unknown): void => {
        const playback = normalizeVodPlayback(value);
        if (playback) updatePlayback(playback);
      })
      .catch((): void => undefined);

    return response;
  };
}

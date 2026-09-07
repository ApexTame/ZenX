import { getKickRoute } from '~/common/kickRoute';
import { getChannel } from '~/lib/Kick/getChannel';
import { getVodReplaySource } from '~/lib/Kick/getVideo';

export function parsePlaybackTime(value: string): number | null {
  const parts = value.trim().split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) return null;

  const [first = 0, second = 0, third] = parts;
  if (second >= 60 || (third !== undefined && third >= 60)) return null;
  return third === undefined ? first * 60 + second : first * 3_600 + second * 60 + third;
}

export function formatVodLocalTime(
  startedAt: number,
  offsetSeconds: number,
  locale?: Intl.LocalesArgument,
  timeZone?: string,
): string {
  const timestamp = startedAt + offsetSeconds * 1_000;
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone }).format(timestamp);
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(timestamp);
  return `${time} ${date}`;
}

const separator = ' - ';

function getBaseText(value: string): string {
  const start = value.lastIndexOf(' (');
  return start >= 0 && value.endsWith(')') ? value.slice(0, start) : value;
}

export function startLocalTime(): () => void {
  const controller = new AbortController();
  const hoverTimes = new Map<HTMLElement, string>();
  let routeKey = '';
  let request = 0;
  let startedAt: number | null = null;
  let video: HTMLVideoElement | null = null;
  let currentTime: HTMLElement | null = null;
  let currentBaseText = '';
  let frame = 0;

  const restoreCurrentTime = (): void => {
    if (currentTime && currentBaseText && currentTime.textContent !== currentBaseText) {
      currentTime.textContent = currentBaseText;
    }
  };

  const restoreHoverTimes = (): void => {
    hoverTimes.forEach((text, element) => {
      if (element.isConnected) element.textContent = text;
    });
    hoverTimes.clear();
  };

  const updateCurrentTime = (): void => {
    if (!video?.paused || !currentTime || startedAt === null) return;
    const text = currentTime.textContent?.trim() ?? '';
    currentBaseText = getBaseText(text) || currentBaseText;
    const nextText = `${currentBaseText} (${formatVodLocalTime(startedAt, video.currentTime)})`;
    if (currentTime.textContent !== nextText) currentTime.textContent = nextText;
  };

  const updateHoverTimes = (): void => {
    for (const element of hoverTimes.keys()) {
      if (!element.isConnected) hoverTimes.delete(element);
    }
    if (startedAt === null) return;
    const replayStartedAt = startedAt;

    document.querySelectorAll<HTMLElement>('span.absolute.tabular-nums:not(.hidden)').forEach((element) => {
      const text = element.textContent?.trim() ?? '';
      if (!text || text.includes(separator)) return;
      const seconds = parsePlaybackTime(text);
      if (seconds === null) return;
      hoverTimes.set(element, text);
      element.textContent = `${text}${separator}${formatVodLocalTime(replayStartedAt, seconds)}`;
    });
  };

  const unbindVideo = (): void => {
    restoreCurrentTime();
    video?.removeEventListener('pause', updateCurrentTime);
    video?.removeEventListener('play', restoreCurrentTime);
    video?.removeEventListener('seeked', updateCurrentTime);
    video = null;
    currentTime = null;
    currentBaseText = '';
  };

  const bindVideo = (): void => {
    const nextVideo = document.querySelector<HTMLVideoElement>('video');
    const nextTime = document.querySelector<HTMLElement>('span.tabular-nums.px-0');
    if (nextVideo === video && nextTime === currentTime) return;

    unbindVideo();
    if (!nextVideo || !nextTime) return;
    video = nextVideo;
    currentTime = nextTime;
    currentBaseText = getBaseText(nextTime.textContent?.trim() ?? '');
    video.addEventListener('pause', updateCurrentTime);
    video.addEventListener('play', restoreCurrentTime);
    video.addEventListener('seeked', updateCurrentTime);
    updateCurrentTime();
  };

  const loadRoute = async (videoId: string, channelSlug: string, token: number): Promise<void> => {
    try {
      const channel = await getChannel(channelSlug, controller.signal);
      const source = await getVodReplaySource(videoId, channel.id, channel.slug, controller.signal);
      if (controller.signal.aborted || token !== request) return;
      startedAt = source.startedAt;
      bindVideo();
      updateCurrentTime();
      updateHoverTimes();
    } catch {
      // Leave Kick's original playback times unchanged when metadata is unavailable.
    }
  };

  const synchronize = (): void => {
    frame = 0;
    const route = getKickRoute(window.location.pathname, window.location.search);
    const nextRouteKey = route.kind === 'vod' ? route.videoId : '';

    if (nextRouteKey !== routeKey) {
      request += 1;
      routeKey = nextRouteKey;
      startedAt = null;
      unbindVideo();
      restoreHoverTimes();
      if (route.kind === 'vod') void loadRoute(route.videoId, route.channelSlug, request);
    }

    if (!routeKey || startedAt === null) return;
    bindVideo();
    updateCurrentTime();
    updateHoverTimes();
  };

  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(synchronize);
  };

  synchronize();
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { attributes: true, childList: true, characterData: true, subtree: true });

  return (): void => {
    controller.abort();
    observer.disconnect();
    if (frame) cancelAnimationFrame(frame);
    unbindVideo();
    restoreHoverTimes();
  };
}

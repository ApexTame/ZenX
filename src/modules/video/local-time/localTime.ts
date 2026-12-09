import { parsePlaybackTime } from '~/common/playbackTime';
import { getKickRoute } from '~/common/kickRoute';
import { clampVodSeekPreview } from '~/composables/clampVodSeekPreview';
import { findFiberParent, watchReactComponents, watchReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { getChannel } from '~/lib/Kick/getChannel';
import { getVodReplaySource } from '~/lib/Kick/getVideo';

const vodLocalTimeFormatOptions: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
};

let defaultVodLocalTimeFormatter: Intl.DateTimeFormat | null = null;

function createVodLocalTimeFormatter(locale?: Intl.LocalesArgument, timeZone?: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(
    locale,
    timeZone ? { ...vodLocalTimeFormatOptions, timeZone } : vodLocalTimeFormatOptions,
  );
}

export function formatVodLocalTime(
  startedAt: number,
  offsetSeconds: number,
  locale?: Intl.LocalesArgument,
  timeZone?: string,
): string {
  const timestamp = startedAt + offsetSeconds * 1_000;
  const formatter =
    locale === undefined && timeZone === undefined
      ? (defaultVodLocalTimeFormatter ??= createVodLocalTimeFormatter())
      : createVodLocalTimeFormatter(locale, timeZone);
  return formatter.format(timestamp);
}

function hasPrecedingDurationSibling(owner: ReactFiber): boolean {
  for (let sibling = owner.return?.child ?? null; sibling && sibling !== owner; sibling = sibling.sibling) {
    if (typeof (sibling.memoizedProps && Reflect.get(sibling.memoizedProps, 'durationMs')) === 'number') {
      return true;
    }
  }
  return false;
}

interface TimeLabel {
  element: HTMLElement;
  base: string;
  seconds: number;
  kind: 'current' | 'hover';
  rendered: string | null;
}

export function startLocalTime(): () => void {
  let video: HTMLVideoElement | null = null;
  let startedAt: number | null = null;
  const labels = new Map<HTMLElement, TimeLabel>();

  const write = (label: TimeLabel, text: string): void => {
    const node = label.element.firstChild;
    if (node instanceof Text) node.data = text;
  };
  const restore = (label: TimeLabel): void => {
    if (label.rendered !== null && label.element.firstChild?.textContent === label.rendered) write(label, label.base);
    label.rendered = null;
  };
  const update = (): void => {
    labels.forEach((label) => {
      if (!label.base || startedAt === null || !video || (label.kind === 'current' && !video.paused)) {
        restore(label);
        return;
      }
      const localTime = formatVodLocalTime(startedAt, label.kind === 'current' ? video.currentTime : label.seconds);
      const text = label.kind === 'current' ? `${label.base} (${localTime})` : `${label.base} - ${localTime}`;
      label.rendered = text;
      if (label.element.firstChild?.textContent !== text) write(label, text);
    });
  };
  const stopVideo = watchReactHost(
    (props, fiber) =>
      fiber.type === 'video' && props.id === 'video-player' && getKickRoute(window.location.pathname).kind === 'vod',
    (host) => {
      const route = getKickRoute(window.location.pathname);
      if (!(host instanceof HTMLVideoElement) || route.kind !== 'vod') return (): void => undefined;
      const controller = new AbortController();
      labels.forEach(restore);
      video = host;
      startedAt = null;
      host.addEventListener('pause', update);
      host.addEventListener('play', update);
      host.addEventListener('seeked', update);
      getChannel(route.channelSlug, controller.signal)
        .then((channel) => getVodReplaySource(route.videoId, channel.id, channel.slug, controller.signal))
        .then((source) => {
          if (controller.signal.aborted || video !== host) return;
          startedAt = source.startedAt;
          update();
        })
        .catch(() => {
          // Keep native playback labels when replay metadata is unavailable.
        });
      return (): void => {
        controller.abort();
        host.removeEventListener('pause', update);
        host.removeEventListener('play', update);
        host.removeEventListener('seeked', update);
        if (video !== host) return;
        labels.forEach(restore);
        video = null;
        startedAt = null;
      };
    },
    { id: 'video-player', enabled: () => getKickRoute(window.location.pathname).kind === 'vod' },
  );
  const stopLabels = watchReactComponents<Record<string, unknown>, TimeLabel>({
    filter: 'host',
    hostTag: 'span',
    enabled: () => Boolean(video) && getKickRoute(window.location.pathname).kind === 'vod',
    identify: (fiber) => {
      if (fiber.type !== 'span' || !(fiber.stateNode instanceof HTMLElement) || !video) return null;
      const owner = fiber.return;
      const durationMs = owner?.memoizedProps && Reflect.get(owner.memoizedProps, 'durationMs');
      const current = typeof durationMs === 'number';
      // Kick renders elapsed time and total duration with the same durationMs component in one row.
      // Rejecting later siblings avoids matching total duration before video.duration is available.
      if (current && owner && hasPrecedingDurationSibling(owner)) return null;
      if (
        !current &&
        (fiber.memoizedProps?.role === 'slider' ||
          !fiber.memoizedProps?.ref ||
          !findFiberParent<Record<string, unknown>>(
            owner,
            (parent) =>
              typeof parent.memoizedProps?.durationInMs === 'number' &&
              typeof parent.memoizedProps.handleSeekbarClick === 'function',
            8,
          ))
      )
        return null;
      const route = getKickRoute(window.location.pathname);
      if (route.kind !== 'vod' || getPlayerVideo(fiber.stateNode) !== video) return null;
      return {
        key: `${route.videoId}:${current ? 'current' : 'hover'}`,
        data: { element: fiber.stateNode, base: '', seconds: 0, kind: current ? 'current' : 'hover', rendered: null },
      };
    },
    hook: (_fiber, label) => {
      const unclamp = label.kind === 'hover' ? clampVodSeekPreview(label.element) : undefined;
      labels.set(label.element, label);
      const readLabel = (): void => {
        const text = label.element.firstChild?.textContent ?? '';
        if (text === label.rendered) return;
        const seconds = parsePlaybackTime(text);
        label.base = seconds === null ? '' : text;
        label.seconds = seconds ?? 0;
        label.rendered = null;
        update();
      };
      // Kick writes the seek preview through a ref, outside React renders.
      const observer = new MutationObserver(readLabel);
      observer.observe(label.element, { childList: true, characterData: true, subtree: true });
      readLabel();
      return (): void => {
        observer.disconnect();
        unclamp?.();
        restore(label);
        if (labels.get(label.element) === label) labels.delete(label.element);
      };
    },
  });

  return (): void => {
    stopLabels();
    stopVideo();
  };
}

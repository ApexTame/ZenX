import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { parsePlaybackTime } from '~/common/playbackTime';
import { clampVodSeekPreview } from '~/composables/clampVodSeekPreview';
import { findFiberParent, findReactComponent, watchReactComponents, watchReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { createObjectId, getPlayerVideo } from '~/composables/usePlayerHost';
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

function findSeekbar(owner: ReactFiber | null): ReactFiber | null {
  return findFiberParent<Record<string, unknown>>(
    owner,
    (parent) =>
      typeof parent.memoizedProps?.durationInMs === 'number' &&
      typeof parent.memoizedProps.handleSeekbarClick === 'function',
    8,
  );
}

interface TimeLabel {
  element: HTMLElement;
  kind: 'current' | 'hover';
  getHoverPx?: () => number | undefined;
}

function watchTimeLabel({ element, kind, getHoverPx }: TimeLabel, getTime: (base: string) => string | null) {
  const unclamp = kind === 'hover' ? clampVodSeekPreview(element, getHoverPx) : undefined;
  let base = '';
  let rendered: string | null = null;
  const refresh = (): void => {
    const node = element.firstChild;
    if (!(node instanceof Text)) return;
    if (node.data !== rendered) base = node.data;
    const time = base && getTime(base);
    rendered = time ? (kind === 'current' ? `${base} (${time})` : `${base} - ${time}`) : base;
    if (node.data !== rendered) node.data = rendered;
  };
  // Kick writes the seek preview through a ref, outside React renders.
  const observer = new MutationObserver(() => {
    if (element.firstChild?.textContent !== rendered) refresh();
  });
  observer.observe(element, { childList: true, characterData: true, subtree: true });
  refresh();
  return {
    refresh,
    stop: (): void => {
      observer.disconnect();
      unclamp?.();
      const node = element.firstChild;
      if (node instanceof Text && node.data === rendered && rendered !== base) node.data = base;
    },
  };
}

interface LivePreview {
  element: HTMLElement;
  startedAt: number;
  duration: number | null;
  lastShowRef: Record<string, unknown> | null;
}

function watchLivePreview(): () => void {
  const identify = createObjectId();
  return watchReactComponents<{ previewRef?: unknown }, LivePreview>({
    prop: 'previewRef',
    enabled: () => {
      const route = getKickRoute(location.pathname, location.search, location.hostname);
      return route.kind === 'channel' || route.kind === 'event';
    },
    identify: (fiber) => {
      // Kick renders the caption ref immediately before the storyboard component.
      const caption = fiber.return?.child;
      if (caption?.type !== 'span' || caption.sibling !== fiber || !(caption.stateNode instanceof HTMLElement))
        return null;
      const seekbar = findSeekbar(fiber.return);
      const owner = asRecord(seekbar?.return?.memoizedProps);
      const stream = asRecord(owner?.currentVideoInformations);
      if (stream?.type !== 'livestream' || typeof owner?.startedAt !== 'string') return null;
      const startedAt = Date.parse(owner.startedAt);
      if (!Number.isFinite(startedAt)) return null;
      const duration =
        typeof stream.duration === 'number' && Number.isFinite(stream.duration) && stream.duration > 0
          ? stream.duration
          : null;
      const storyboard = findReactComponent<{ lastShowRef?: unknown }>(
        (child) => !!child.memoizedProps?.lastShowRef,
        fiber,
      );
      const lastShowRef = asRecord(storyboard?.memoizedProps?.lastShowRef);
      return {
        key: `${identify(caption.stateNode)}:${startedAt}:${duration}:${lastShowRef ? identify(lastShowRef) : 0}`,
        data: { element: caption.stateNode, startedAt, duration, lastShowRef },
      };
    },
    hook: (_fiber, { element, startedAt, duration, lastShowRef }) => {
      const getHoverPx = (): number | undefined => {
        const hover = asRecord(lastShowRef?.current)?.hoverPx;
        return typeof hover === 'number' && Number.isFinite(hover) ? hover : undefined;
      };
      return watchTimeLabel({ element, kind: 'hover', getHoverPx }, (base) => {
        // The ref preserves the exact hovered position even when Kick rounds the caption to LIVE.
        const seconds = asRecord(lastShowRef?.current)?.timeSec;
        if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) {
          return formatVodLocalTime(startedAt, seconds);
        }
        // Before thumbnails load, Kick shows the distance back from the live edge.
        const behind = base.startsWith('-') ? parsePlaybackTime(base.slice(1)) : null;
        if (behind === null) return null;
        return formatVodLocalTime(duration === null ? Date.now() : startedAt + duration, -behind);
      }).stop;
    },
  });
}

export function startLocalTime(): () => void {
  let video: HTMLVideoElement | null = null;
  let startedAt: number | null = null;
  const labels = new Set<() => void>();
  const update = (): void => labels.forEach((refresh) => refresh());
  const stopLive = watchLivePreview();
  const stopVideo = watchReactHost(
    (props, fiber) =>
      fiber.type === 'video' && props.id === 'video-player' && getKickRoute(window.location.pathname).kind === 'vod',
    (host) => {
      const route = getKickRoute(window.location.pathname);
      if (!(host instanceof HTMLVideoElement) || route.kind !== 'vod') return (): void => undefined;
      const controller = new AbortController();
      video = host;
      startedAt = null;
      update();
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
        video = null;
        startedAt = null;
        update();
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
      if (!current && (fiber.memoizedProps?.role === 'slider' || !fiber.memoizedProps?.ref || !findSeekbar(owner)))
        return null;
      const route = getKickRoute(window.location.pathname);
      if (route.kind !== 'vod' || getPlayerVideo(fiber.stateNode) !== video) return null;
      return {
        key: `${route.videoId}:${current ? 'current' : 'hover'}`,
        data: { element: fiber.stateNode, kind: current ? 'current' : 'hover' },
      };
    },
    hook: (_fiber, target) => {
      const label = watchTimeLabel(target, (base) => {
        if (startedAt === null || !video || (target.kind === 'current' && !video.paused)) return null;
        const seconds = parsePlaybackTime(base);
        if (seconds === null) return null;
        return formatVodLocalTime(startedAt, target.kind === 'current' ? video.currentTime : seconds);
      });
      labels.add(label.refresh);
      return (): void => {
        labels.delete(label.refresh);
        label.stop();
      };
    },
  });

  return (): void => {
    stopLive();
    stopLabels();
    stopVideo();
  };
}

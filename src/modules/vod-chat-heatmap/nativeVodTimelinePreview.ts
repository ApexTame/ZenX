import { parsePlaybackTime } from '~/common/playbackTime';
import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import type { VodChatHeatmapStore } from '~/modules/vod-chat-heatmap/vodChatHeatmapStore';

export function startNativeVodTimelinePreview(
  video: HTMLVideoElement,
  progress: HTMLElement,
  store: VodChatHeatmapStore,
): () => void {
  const track = progress.parentElement;
  if (!track) return (): void => {};
  const controls = track.parentElement;
  track.classList.add('zenx-vod-timeline-seekbar');
  controls?.classList.add('zenx-vod-timeline-controls');
  let width = track.clientWidth;
  const updates = new Set<() => void>();
  const update = (): void => updates.forEach((refresh) => refresh());
  const resize = new ResizeObserver(() => {
    width = track.clientWidth;
    update();
  });
  resize.observe(track);
  const unsubscribe = store.subscribe(update);
  const stopLabel = watchReactHost(
    (props, fiber) =>
      fiber.type === 'span' &&
      props.role !== 'slider' &&
      Boolean(props.ref) &&
      fiber.stateNode instanceof HTMLElement &&
      track.contains(fiber.stateNode) &&
      Boolean(
        findFiberParent<Record<string, unknown>>(
          fiber.return,
          (parent) =>
            typeof parent.memoizedProps?.durationInMs === 'number' &&
            typeof parent.memoizedProps.handleSeekbarClick === 'function',
          8,
        ),
      ),
    (label) => {
      const suffix = label.ownerDocument.createElement('span');
      suffix.className = 'zenx-vod-timeline-native-event';
      const refresh = (): void => {
        const text = label.firstChild;
        const timestamp = text instanceof Text ? text.data.match(/^\d+:\d{2}(?::\d{2})?/)?.[0] : undefined;
        const seconds = timestamp ? parsePlaybackTime(timestamp) : null;
        const tolerance = width > 0 ? (video.duration / width) * 6 : 0;
        const marker =
          seconds === null || !Number.isFinite(tolerance)
            ? undefined
            : store
                .getSnapshot()
                .markers.find((entry) => entry.kind !== 'emote' && Math.abs(entry.time - seconds) <= tolerance);
        if (!marker) {
          suffix.remove();
          return;
        }
        const value = ` \u00b7 ${marker.kind === 'spike' ? 'Chat spike' : marker.label}`;
        if (suffix.textContent !== value) suffix.textContent = value;
        if (suffix.parentNode !== label) label.append(suffix);
      };
      // Kick replaces this label's text through its seek-preview ref.
      const observer = new MutationObserver(refresh);
      observer.observe(label, { childList: true, characterData: true, subtree: true });
      updates.add(refresh);
      refresh();
      return (): void => {
        updates.delete(refresh);
        observer.disconnect();
        suffix.remove();
      };
    },
    video.ownerDocument,
  );
  return (): void => {
    stopLabel();
    unsubscribe();
    resize.disconnect();
    track.classList.remove('zenx-vod-timeline-seekbar');
    controls?.classList.remove('zenx-vod-timeline-controls');
  };
}

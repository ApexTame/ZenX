import { parsePlaybackTime } from '~/common/playbackTime';
import { clampVodSeekPreview } from '~/composables/clampVodSeekPreview';
import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import type { VodChatHeatmapStore } from '~/modules/video/vod-chat-heatmap/vodChatHeatmapStore';
import type { TimelineMarker } from '~/modules/video/vod-chat-heatmap/vodChatTimeline';

export function startNativeVodTimelinePreview(
  video: HTMLVideoElement,
  track: HTMLElement,
  store: VodChatHeatmapStore,
): () => void {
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
      const unclamp = clampVodSeekPreview(label);
      const preview = label.parentElement;
      preview?.classList.add('zenx-vod-timeline-native-preview');
      const suffix = label.ownerDocument.createElement('span');
      suffix.className = 'zenx-vod-timeline-native-event';
      const refresh = (): void => {
        const text = label.firstChild;
        const timestamp = text instanceof Text ? text.data.match(/^\d+:\d{2}(?::\d{2})?/)?.[0] : undefined;
        const seconds = timestamp ? parsePlaybackTime(timestamp) : null;
        const snapshot = store.getSnapshot();
        const duration = snapshot.duration > 0 ? snapshot.duration : video.duration;
        let distance = width > 0 ? (duration / width) * 6 + 0.5 : 0;
        let marker: TimelineMarker | undefined;
        if (seconds !== null && Number.isFinite(distance)) {
          for (const entry of snapshot.markers) {
            if (entry.kind === 'emote') continue;
            const offset = Math.abs(entry.time - seconds);
            if (offset > distance) continue;
            distance = offset;
            marker = entry;
          }
        }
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
        unclamp();
        suffix.remove();
        preview?.classList.remove('zenx-vod-timeline-native-preview');
      };
    },
    video.ownerDocument,
  );
  return (): void => {
    stopLabel();
    unsubscribe();
    resize.disconnect();
  };
}

import { watchNativeVodSeekLabel } from '~/composables/clampVodSeekPreview';
import type { VodChatHeatmapStore } from '~/modules/video/vod-chat-heatmap/vodChatHeatmapStore';
import type { TimelineMarker } from '~/modules/video/vod-chat-heatmap/vodChatTimeline';

export function startNativeVodTimelinePreview(
  video: HTMLVideoElement,
  track: HTMLElement,
  store: VodChatHeatmapStore,
): () => void {
  const preview = watchNativeVodSeekLabel(video, track, 'zenx-vod-timeline-native-preview', (seconds, width) => {
    const snapshot = store.getSnapshot();
    const duration = snapshot.duration > 0 ? snapshot.duration : video.duration;
    let distance = width > 0 ? (duration / width) * 6 + 0.5 : 0;
    if (!Number.isFinite(distance)) return null;

    let marker: TimelineMarker | undefined;
    for (const entry of snapshot.markers) {
      if (entry.kind === 'emote') continue;
      const offset = Math.abs(entry.time - seconds);
      if (offset > distance) continue;
      distance = offset;
      marker = entry;
    }

    return marker ? ` \u00b7 ${marker.kind === 'spike' ? 'Chat spike' : marker.label}` : null;
  });

  const unsubscribe = store.subscribe(preview.refresh);
  return (): void => {
    preview.stop();
    unsubscribe();
  };
}

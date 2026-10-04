import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { Tooltip } from '~/UI/Tooltip';
import type { VodChatHeatmapStore } from '~/modules/vod-chat-heatmap/vodChatHeatmapStore';

interface VodChatHeatmapProps {
  store: VodChatHeatmapStore;
  video: HTMLVideoElement;
  progress: HTMLElement;
  videoId: string;
  channelSlug: string;
  onSeek: (seconds: number) => void;
}

function createAreaPath(activity: number[]): string {
  if (!activity.length) return '';
  const maximum = Math.max(1, ...activity);
  const points = activity.map((rate, index) => ({
    x: ((index + 0.5) / activity.length) * 1_000,
    y: 40 - (rate / maximum) * 38,
  }));
  let path = `M0 40 L0 ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const point = points[index],
      next = points[index + 1];
    path += ` Q${point.x} ${point.y} ${(point.x + next.x) / 2} ${(point.y + next.y) / 2}`;
  }
  const last = points.at(-1)!;
  return `${path} Q${last.x} ${last.y} 1000 ${last.y} L1000 40 Z`;
}

export function VodChatHeatmap({ store, video, progress, videoId, channelSlug, onSeek }: VodChatHeatmapProps) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [selected, setSelected] = useState(0);
  const [trackHeight, setTrackHeight] = useState(4);
  useLayoutEffect(() => {
    const update = (): void => setTrackHeight(progress.getBoundingClientRect().height);
    const observer = new ResizeObserver(update);
    observer.observe(progress);
    update();
    return (): void => observer.disconnect();
  }, [progress]);
  if (state.videoId !== videoId) return null;
  const count = state.activity.length;
  const index = Math.min(selected, Math.max(0, count - 1));
  const seconds = count ? ((index + 0.5) / count) * video.duration : 0;
  const time = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`;
  const loaded = state.status === 'ready' || index < Math.round(state.progress * count);
  const status =
    state.status === 'error'
      ? 'Chat activity unavailable. Click to retry.'
      : !loaded
        ? `Loading chat activity · ${Math.round(state.progress * 100)}%`
        : `${Math.round(state.activity[index] ?? 0)} messages/min estimated`;
  const pick = (element: HTMLElement, x: number): number => {
    const bounds = element.getBoundingClientRect();
    return Math.max(0, Math.min(count - 1, Math.floor(((x - bounds.left) / bounds.width) * count)));
  };
  const jump = (target: number): void => {
    if (state.status === 'error') {
      store.load(channelSlug, videoId, video.duration);
      return;
    }
    if (count && (state.status === 'ready' || target < Math.round(state.progress * count)))
      onSeek(((target + 0.5) / count) * video.duration);
  };

  return (
    <Tooltip
      variant="chat"
      followPointerX
      content={
        <div className="zenx-vod-chat-heatmap-info">
          <span>{time} · Chat activity</span>
          <span>{status}</span>
          <span>Sampled across the VOD. Click to jump.</span>
        </div>
      }
    >
      <button
        className="zenx-vod-chat-heatmap"
        style={{ bottom: trackHeight }}
        aria-label="VOD chat activity. Use arrow keys to choose a moment, then Enter to jump."
        onPointerMove={(event) => {
          if (count) setSelected(pick(event.currentTarget, event.clientX));
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            jump(index);
            return;
          }
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          setSelected(
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? Math.max(0, count - 1)
                : Math.max(0, Math.min(count - 1, index + (event.key === 'ArrowRight' ? 1 : -1))),
          );
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const target = event.detail ? pick(event.currentTarget, event.clientX) : index;
          jump(target);
        }}
      >
        <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
          <path d={createAreaPath(state.activity)} vectorEffect="non-scaling-stroke" />
        </svg>
      </button>
    </Tooltip>
  );
}

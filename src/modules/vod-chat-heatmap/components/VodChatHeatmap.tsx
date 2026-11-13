import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { VodChatHeatmapStore } from '~/modules/vod-chat-heatmap/vodChatHeatmapStore';
import { VodTimelinePreview } from '~/modules/vod-chat-heatmap/components/VodTimelinePreview';
import { VodTimelineMarker } from '~/modules/vod-chat-heatmap/components/VodTimelineMarker';

interface VodChatHeatmapProps {
  store: VodChatHeatmapStore;
  video: HTMLVideoElement;
  progress: HTMLElement;
  host: HTMLElement;
  controlsVisible: boolean;
  videoId: string;
  channelSlug: string;
  onSeek: (seconds: number) => void;
}

interface Selection {
  videoId: string;
  index: number;
  markerId: string | null;
}

interface TrackGeometry {
  left: number;
  right: number;
  bottom: number;
  width: number;
  edge: number;
}

function createAreaPath(activity: number[]): string {
  if (!activity.length) return '';
  const maximum = Math.max(1, ...activity);
  const points = activity.map((rate, index) => ({
    x: ((index + 0.5) / activity.length) * 1_000,
    y: 36 - Math.sqrt(Math.max(0, rate) / maximum) * 32,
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

export function VodChatHeatmap({
  store,
  video,
  progress,
  host,
  controlsVisible,
  videoId,
  channelSlug,
  onSeek,
}: VodChatHeatmapProps) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [selection, setSelection] = useState<Selection>({ videoId, index: 0, markerId: null });
  const selectionRef = useRef(selection);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const boundsRef = useRef<DOMRect | null>(null);
  const [bounds, setBounds] = useState<DOMRect | null>(null);
  const [geometry, setGeometry] = useState<TrackGeometry | null>(null);
  const geometryRef = useRef<TrackGeometry | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const previewId = useId();
  const path = useMemo(() => createAreaPath(state.activity), [state.activity]);
  const peak = Math.max(1, ...state.activity);

  useLayoutEffect(() => {
    const update = (): void => {
      if (!host.isConnected) return;
      const hostBox = host.getBoundingClientRect();
      const track = progress.parentElement;
      let next = geometryRef.current;
      if (controlsVisible && progress.isConnected && track?.isConnected) {
        const trackBox = track.getBoundingClientRect();
        const lineBox = progress.getBoundingClientRect();
        if (trackBox.width <= 0) return;
        const left = trackBox.left - hostBox.left - host.clientLeft;
        next = {
          left,
          right: host.clientWidth - left - trackBox.width,
          bottom: host.clientHeight - (lineBox.top + lineBox.height / 2 - hostBox.top - host.clientTop),
          width: trackBox.width,
          edge: lineBox.height / 2,
        };
      } else if (next) {
        next = { ...next, width: Math.max(0, host.clientWidth - next.left - next.right) };
      }
      if (!next) return;
      geometryRef.current = next;
      setGeometry(next);
      const box = new DOMRect(
        hostBox.left + host.clientLeft + next.left,
        hostBox.top + host.clientTop + host.clientHeight - next.bottom - next.edge - 28,
        next.width,
        28,
      );
      boundsRef.current = box;
      setBounds(box);
    };
    const observer = new ResizeObserver(update);
    observer.observe(host);
    if (controlsVisible && progress.isConnected && progress.parentElement) {
      observer.observe(progress.parentElement);
      observer.observe(progress);
    }
    update();
    return (): void => observer.disconnect();
  }, [progress, host, controlsVisible, state.videoId]);

  if (state.videoId !== videoId) return null;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  const count = state.bins.length;
  const index = Math.max(0, Math.min(selection.videoId === videoId ? selection.index : 0, count - 1));
  const bin = state.bins[index];
  const marker =
    selection.videoId === videoId ? state.markers.find((entry) => entry.id === selection.markerId) : undefined;
  const selectedTime = marker?.time ?? (bin ? (bin.start + bin.end) / 2 : 0);
  const visible = hovered || focused;
  const fraction = duration ? selectedTime / duration : 0;
  const empty = state.status === 'ready' && !state.activity.some((rate) => rate > 0);
  const status =
    state.status === 'error'
      ? 'Activity unavailable · Retry'
      : state.status === 'loading'
        ? `Loading activity · ${Math.round(state.progress * 100)}%`
        : empty
          ? 'No chat activity found'
          : null;

  const measureBounds = (): void => {
    const box = buttonRef.current?.getBoundingClientRect();
    if (!box?.width) return;
    boundsRef.current = box;
    setBounds(box);
  };
  const select = (nextIndex: number, markerId: string | null = null): void => {
    const next = { videoId, index: Math.max(0, Math.min(nextIndex, Math.max(0, count - 1))), markerId };
    const previous = selectionRef.current;
    if (previous.videoId === next.videoId && previous.index === next.index && previous.markerId === next.markerId)
      return;
    selectionRef.current = next;
    setSelection(next);
  };
  const pick = (x: number, markerId: string | null = null): number => {
    const event = state.markers.find((entry) => entry.id === markerId);
    if (event) return state.bins.findIndex((entry) => entry.start <= event.time && entry.end > event.time);
    const box = boundsRef.current;
    return box?.width ? Math.max(0, Math.min(count - 1, Math.floor(((x - box.left) / box.width) * count))) : 0;
  };
  const markerAt = (target: EventTarget): string | null =>
    target instanceof Element
      ? (target.closest<HTMLElement>('[data-timeline-marker]')?.dataset.timelineMarker ?? null)
      : null;
  const jump = (target: number, markerId: string | null): void => {
    if (state.status === 'error') {
      store.load(channelSlug, videoId, duration);
      return;
    }
    const targetBin = state.bins[target];
    if (!targetBin?.loaded || !duration) return;
    const event = state.markers.find((entry) => entry.id === markerId);
    onSeek(Math.min(duration, Math.max(0, event?.time ?? (targetBin.start + targetBin.end) / 2)));
  };

  return (
    <>
      <div
        className="zenx-vod-timeline"
        data-status={state.status}
        hidden={!geometry || (!controlsVisible && !hovered && !focused)}
        style={{ left: geometry?.left, width: geometry?.width, bottom: geometry?.bottom }}
        onPointerEnter={(event) => {
          measureBounds();
          setHovered(true);
          const markerId = markerAt(event.target);
          select(pick(event.clientX, markerId), markerId);
        }}
        onPointerMove={(event) => {
          if (count) {
            const markerId = markerAt(event.target);
            select(pick(event.clientX, markerId), markerId);
          }
        }}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => {
          measureBounds();
          setFocused(buttonRef.current?.matches(':focus-visible') ?? false);
          if (!hovered) select(duration ? Math.floor((video.currentTime / duration) * count) : 0);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          buttonRef.current?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (!['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key))
            return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'Enter' || event.key === ' ') {
            const targetMarker = markerAt(event.target);
            jump(targetMarker ? pick(0, targetMarker) : index, targetMarker ?? marker?.id ?? null);
          } else if (event.key === 'PageUp' || event.key === 'PageDown') {
            const next =
              event.key === 'PageUp'
                ? state.markers.findLast((entry) => entry.time < selectedTime)
                : state.markers.find((entry) => entry.time > selectedTime);
            if (next)
              select(
                state.bins.findIndex((entry) => entry.start <= next.time && entry.end > next.time),
                next.id,
              );
          } else {
            select(
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? count - 1
                  : index + (event.key === 'ArrowRight' ? 1 : -1),
            );
          }
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const targetMarker = markerAt(event.target);
          const markerId = targetMarker ?? (event.detail ? null : (marker?.id ?? null));
          jump(targetMarker || event.detail ? pick(event.clientX, markerId) : index, markerId);
        }}
      >
        <button
          ref={buttonRef}
          type="button"
          className="zenx-vod-chat-heatmap"
          aria-label="VOD activity timeline. Arrow keys choose a chat window, Page Up and Page Down choose moments, Enter jumps."
          aria-describedby={
            visible && (!marker || marker.kind === 'emote') && bin?.emotes.length ? previewId : undefined
          }
          style={{ bottom: geometry?.edge, pointerEvents: state.status === 'error' ? 'auto' : undefined }}
        >
          <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
            <path d={path} vectorEffect="non-scaling-stroke" />
          </svg>
          {visible && count > 0 && (
            <span className="zenx-vod-timeline-cursor" style={{ left: `${fraction * 100}%` }} aria-hidden="true" />
          )}
          {status && <span className="zenx-vod-timeline-status">{status}</span>}
        </button>
        {state.markers
          .filter((entry) => controlsVisible || entry.kind === 'emote')
          .map((entry) => (
            <VodTimelineMarker
              key={`${entry.id}:${entry.emote?.imageUrl ?? ''}`}
              marker={entry}
              duration={duration}
              selected={entry.id === marker?.id}
              height={
                entry.kind === 'emote'
                  ? Math.sqrt(
                      (state.bins.find((window) => window.start <= entry.time && window.end > entry.time)?.rate ?? 0) /
                        peak,
                    ) *
                      22 +
                    (geometry?.edge ?? 2)
                  : 0
              }
            />
          ))}
      </div>
      {visible && bounds && (!marker || marker.kind === 'emote') && (
        <VodTimelinePreview
          id={previewId}
          bin={bin}
          marker={marker}
          bounds={bounds}
          fraction={fraction}
          pageDocument={video.ownerDocument}
        />
      )}
    </>
  );
}

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { watchNativeVodSeekLabel } from '~/composables/clampVodSeekPreview';
import { findSectionAtTime } from '~/modules/chat/chat-search/core/transcript/sectionDetector';
import { TranscriptSeekTitleLimit } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { getVodTranscriptEntry } from '~/modules/chat/chat-search/core/transcript/vodTranscriptHub';

interface VodSectionsTimelineProps {
  video: HTMLVideoElement;
  progress: HTMLElement;
  track: HTMLElement;
  channelSlug: string;
  videoId: string;
}

export function VodSectionsTimeline({
  video,
  progress,
  track,
  channelSlug,
  videoId,
}: VodSectionsTimelineProps): React.JSX.Element | null {
  const entry = getVodTranscriptEntry(channelSlug, videoId);
  const snapshot = useSyncExternalStore(entry.subscribe, entry.getSnapshot, entry.getSnapshot);
  const sections = snapshot.index.sections;
  const [duration, setDuration] = useState(() => (Number.isFinite(video.duration) ? video.duration : 0));
  const [playingSectionId, setPlayingSectionId] = useState<string | null>(() =>
    Number.isFinite(video.currentTime) ? (findSectionAtTime(sections, video.currentTime)?.id ?? null) : null,
  );
  const [trackHeight, setTrackHeight] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    entry.ensureLoaded();
  }, [entry]);

  useEffect(() => {
    const syncDuration = (): void => {
      if (Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
    };
    const syncTime = (): void => {
      if (!Number.isFinite(video.currentTime)) return;
      const nextId = findSectionAtTime(sections, video.currentTime)?.id ?? null;
      setPlayingSectionId((prev) => (prev === nextId ? prev : nextId));
    };

    syncDuration();
    syncTime();
    video.addEventListener('durationchange', syncDuration);
    video.addEventListener('loadedmetadata', syncDuration);
    video.addEventListener('timeupdate', syncTime);
    video.addEventListener('seeked', syncTime);
    return (): void => {
      video.removeEventListener('durationchange', syncDuration);
      video.removeEventListener('loadedmetadata', syncDuration);
      video.removeEventListener('timeupdate', syncTime);
      video.removeEventListener('seeked', syncTime);
    };
  }, [sections, video]);

  useLayoutEffect(() => {
    const update = (): void => setTrackHeight(progress.getBoundingClientRect().height);
    const observer = new ResizeObserver(update);
    observer.observe(progress);
    update();
    return (): void => observer.disconnect();
  }, [progress]);

  const effectiveDuration = Math.max(duration, snapshot.duration, snapshot.index.duration);

  // Append the hovered section title straight into Kick's native seek preview via its React host.
  useEffect(() => {
    if (sections.length < 2) return;
    return watchNativeVodSeekLabel(video, track, 'zenx-sections-native-preview', (seconds) => {
      const section = findSectionAtTime(sections, seconds);
      if (!section) return null;
      const label = section.kind === 'lyrics' ? `${section.title} (Lyrics)` : section.title;
      const compact =
        label.length > TranscriptSeekTitleLimit ? `${label.slice(0, TranscriptSeekTitleLimit - 1).trimEnd()}…` : label;
      return ` \u00b7 ${compact}`;
    }).stop;
  }, [sections, track, video]);

  // Highlight whichever section corresponds to the user's hover position on Kick's seekbar.
  useEffect(() => {
    if (sections.length < 2 || effectiveDuration <= 0) return;

    const onPointerMove = (event: PointerEvent): void => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const section = findSectionAtTime(sections, fraction * effectiveDuration);
      const nextId = section?.id ?? null;
      setHoveredId((current) => (current === nextId ? current : nextId));
    };

    const onPointerLeave = (): void => {
      setHoveredId((current) => (current === null ? current : null));
    };

    track.addEventListener('pointermove', onPointerMove, { passive: true });
    track.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return (): void => {
      track.removeEventListener('pointermove', onPointerMove);
      track.removeEventListener('pointerleave', onPointerLeave);
      setHoveredId(null);
    };
  }, [effectiveDuration, sections, track]);

  if (sections.length < 2 || effectiveDuration <= 0) return null;

  return (
    <div className="zenx-sections-timeline" aria-hidden="true">
      <div className="zenx-sections-strip" style={{ bottom: trackHeight + 2 }}>
        {sections.map((section, index) => {
          const leftPct = Math.min(100, Math.max(0, (section.start / effectiveDuration) * 100));
          const endTime = index + 1 < sections.length ? sections[index + 1]!.start : effectiveDuration;
          const widthPct = Math.max(0, Math.min(100 - leftPct, ((endTime - section.start) / effectiveDuration) * 100));
          if (widthPct <= 0) return null;

          const isCurrent = playingSectionId === section.id;
          const isHovered = hoveredId === section.id;

          return (
            <span
              key={section.id}
              className="zenx-sections-segment"
              data-current={isCurrent || undefined}
              data-hovered={isHovered || undefined}
              style={{
                left: `calc(${leftPct}% + 1px)`,
                width: `max(3px, calc(${widthPct}% - 2px))`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

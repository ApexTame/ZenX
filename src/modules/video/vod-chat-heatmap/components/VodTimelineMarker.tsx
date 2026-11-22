import { useState } from 'react';
import type { TimelineMarker } from '~/modules/video/vod-chat-heatmap/vodChatTimeline';

interface VodTimelineMarkerProps {
  marker: TimelineMarker;
  duration: number;
  selected: boolean;
  height: number;
}

export function VodTimelineMarker({ marker, duration, selected, height }: VodTimelineMarkerProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const position = {
    bottom: height,
    left: `${duration ? Math.max(0, Math.min(1, marker.time / duration)) * 100 : 0}%`,
  };
  if (marker.kind !== 'emote')
    return <span className="zenx-vod-timeline-marker" data-kind={marker.kind} style={position} aria-hidden="true" />;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`Jump to ${marker.label}`}
      className="zenx-vod-timeline-marker"
      data-kind={marker.kind}
      data-timeline-marker={marker.id}
      data-selected={selected || undefined}
      style={position}
    >
      {marker.emote &&
        (imageFailed ? (
          <span className="zenx-vod-timeline-marker-label">{marker.emote.name}</span>
        ) : (
          <img
            src={marker.emote.imageUrl}
            alt={marker.emote.name}
            height={16}
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
          />
        ))}
    </button>
  );
}

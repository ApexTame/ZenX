import type { TimelineBin, TimelineMarker } from '~/modules/video/vod-chat-heatmap/vodChatTimeline';

interface VodTimelinePreviewProps {
  id: string;
  bin?: TimelineBin;
  marker?: TimelineMarker;
  fraction: number;
}

function formatTime(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(value / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
    : `${minutes}:${String(value % 60).padStart(2, '0')}`;
}

export function VodTimelinePreview({ id, bin, marker, fraction }: VodTimelinePreviewProps) {
  const eventLabel = marker && marker.kind !== 'emote' ? marker.label : null;
  const emotes = eventLabel ? [] : (bin?.emotes.slice(0, 3) ?? []);
  const largest = Math.max(1, ...emotes.map((emote) => emote.count));
  if (!eventLabel && !emotes.length) return null;
  return (
    <div
      id={id}
      role="tooltip"
      className="zenx-heatmap-preview"
      style={{ left: `clamp(0px, calc(${fraction * 100}% - 102px), max(0px, 100% - 204px))` }}
    >
      <span className="zenx-heatmap-time">{formatTime(marker?.time ?? (bin ? (bin.start + bin.end) / 2 : 0))}</span>
      {eventLabel && <span>{eventLabel}</span>}
      <div className="zenx-heatmap-emotes">
        {emotes.map((emote) => (
          <div key={`${emote.provider}:${emote.id}`} className="zenx-heatmap-emote">
            <span className="zenx-heatmap-emote-fill" style={{ width: `${(emote.count / largest) * 100}%` }} />
            <img src={emote.imageUrl} alt="" width={20} height={20} loading="lazy" decoding="async" />
            <span className="zenx-heatmap-emote-name">{emote.name}</span>
            <span className="zenx-heatmap-emote-count">{emote.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

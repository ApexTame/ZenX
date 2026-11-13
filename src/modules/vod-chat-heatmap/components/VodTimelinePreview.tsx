import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getTooltipPosition } from '~/UI/tooltipPosition';
import type { TimelineBin, TimelineMarker } from '~/modules/vod-chat-heatmap/vodChatTimeline';

interface VodTimelinePreviewProps {
  id: string;
  bin?: TimelineBin;
  marker?: TimelineMarker;
  bounds: DOMRect;
  fraction: number;
  pageDocument: Document;
}

function formatTime(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(value / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
    : `${minutes}:${String(value % 60).padStart(2, '0')}`;
}

export function VodTimelinePreview({ id, bin, marker, bounds, fraction, pageDocument }: VodTimelinePreviewProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const preview = previewRef.current;
    const pageWindow = pageDocument.defaultView;
    if (!preview || !pageWindow) return;
    const x = bounds.left + bounds.width * Math.max(0, Math.min(1, fraction));
    const position = getTooltipPosition(
      new DOMRect(x, bounds.top, 0, bounds.height),
      preview.getBoundingClientRect(),
      'top',
      pageWindow.innerWidth,
      pageWindow.innerHeight,
      'center',
      10,
    );
    const width = preview.getBoundingClientRect().width;
    const left = Math.max(bounds.left, Math.min(position.left, bounds.right - width));
    preview.style.left = `${left}px`;
    preview.style.top = `${position.top}px`;
  }, [bounds, fraction, bin, marker, pageDocument]);

  const emotes = bin?.emotes.slice(0, 3) ?? [];
  const largest = Math.max(1, ...emotes.map((emote) => emote.count));
  if (!emotes.length) return null;
  return createPortal(
    <div ref={previewRef} id={id} role="tooltip" className="zenx-vod-timeline-preview">
      <span className="zenx-vod-timeline-preview-time">
        {formatTime(marker?.time ?? (bin ? (bin.start + bin.end) / 2 : 0))}
      </span>
      <div className="zenx-vod-timeline-emotes">
        {emotes.map((emote) => (
          <div key={`${emote.provider}:${emote.id}`} className="zenx-vod-timeline-emote">
            <span className="zenx-vod-timeline-emote-fill" style={{ width: `${(emote.count / largest) * 100}%` }} />
            <img src={emote.imageUrl} alt="" width={20} height={20} loading="lazy" decoding="async" />
            <span className="zenx-vod-timeline-emote-name">{emote.name}</span>
            <span className="zenx-vod-timeline-emote-count">{emote.count}</span>
          </div>
        ))}
      </div>
    </div>,
    pageDocument.fullscreenElement ?? pageDocument.body,
  );
}

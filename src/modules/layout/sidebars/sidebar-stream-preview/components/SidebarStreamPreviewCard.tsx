import type { CSSProperties } from 'react';
import type {
  SidebarPreviewPosition,
  SidebarPreviewSize,
} from '~/modules/layout/sidebars/sidebar-stream-preview/sidebarStreamPreview';
import type { FollowedChannel } from '~/types/channel';

const CompactViewerFormat = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

interface SidebarStreamPreviewCardProps {
  channel: FollowedChannel;
  position: SidebarPreviewPosition;
  size: SidebarPreviewSize;
  audioEnabled: boolean;
  cardRef: (node: HTMLDivElement | null) => void;
  onPointerEnter: () => void;
  onPointerLeave: (relatedTarget: EventTarget | null) => void;
}

export function SidebarStreamPreviewCard({
  channel,
  position,
  size,
  audioEnabled,
  cardRef,
  onPointerEnter,
  onPointerLeave,
}: SidebarStreamPreviewCardProps): React.JSX.Element {
  const { channelSlug, profilePicture, username, sessionTitle, showViewerCount, viewerCount } = channel;
  const previewUrl = `https://player.kick.com/${encodeURIComponent(channelSlug)}?muted=${String(!audioEnabled)}&autoplay=true`;
  const style: CSSProperties & Record<'--zenx-sidebar-preview-width' | '--zenx-sidebar-preview-height', string> = {
    ...position,
    '--zenx-sidebar-preview-width': `${size.width}px`,
    '--zenx-sidebar-preview-height': `${size.height}px`,
  };

  return (
    <div
      ref={cardRef}
      className="zenx-sidebar-stream-preview"
      style={style}
      onPointerEnter={onPointerEnter}
      onPointerLeave={(event) => onPointerLeave(event.relatedTarget)}
    >
      <div className="zenx-sidebar-stream-preview-media">
        {profilePicture ? <img src={profilePicture} alt="" draggable={false} /> : null}
        <iframe src={previewUrl} title={`${username} live preview`} allow="autoplay" tabIndex={-1} />
        <span>LIVE</span>
      </div>
      <div className="zenx-sidebar-stream-preview-details">
        {profilePicture ? <img src={profilePicture} alt="" draggable={false} /> : null}
        <div className="zenx-sidebar-stream-preview-info">
          <span>{username}</span>
          <span className="zenx-sidebar-stream-preview-title">{sessionTitle || 'Live now'}</span>
        </div>
        {showViewerCount ? (
          <div className="zenx-sidebar-stream-preview-viewers">
            <span />
            {CompactViewerFormat.format(viewerCount)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

import { getSidebarPlayerUrl } from '~/modules/sidebar-stream-preview/sidebarStreamPreview';
import type { SidebarPreviewPosition } from '~/modules/sidebar-stream-preview/sidebarStreamPreview';

interface SidebarStreamPreviewCardProps {
  audioEnabled: boolean;
  avatarUrl: string;
  channelName: string;
  position: SidebarPreviewPosition;
  slug: string;
  streamTitle: string | null;
  viewerCount: string;
}

export function SidebarStreamPreviewCard({
  audioEnabled,
  avatarUrl,
  channelName,
  position,
  slug,
  streamTitle,
  viewerCount,
}: SidebarStreamPreviewCardProps): React.JSX.Element {
  return (
    <div className="zenx-sidebar-stream-preview" style={{ left: position.left, top: position.top }} aria-hidden="true">
      <div className="zenx-sidebar-stream-preview-media">
        {avatarUrl ? <img src={avatarUrl} alt="" draggable={false} /> : null}
        <iframe
          src={getSidebarPlayerUrl(slug, audioEnabled)}
          title={`${channelName} live preview`}
          allow="autoplay"
          tabIndex={-1}
        />
        <span>LIVE</span>
      </div>
      <div className="zenx-sidebar-stream-preview-details">
        {avatarUrl ? <img src={avatarUrl} alt="" draggable={false} /> : null}
        <div className="zenx-sidebar-stream-preview-info">
          <span>{channelName}</span>
          <small>{streamTitle === null ? '\u00a0' : streamTitle || 'Live now'}</small>
        </div>
        {viewerCount ? (
          <div className="zenx-sidebar-stream-preview-viewers">
            <span />
            {viewerCount}
          </div>
        ) : null}
      </div>
    </div>
  );
}

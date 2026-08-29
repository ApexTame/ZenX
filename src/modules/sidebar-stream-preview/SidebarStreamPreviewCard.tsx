import { useState } from 'react';
import type { SidebarPreviewPosition } from '~/modules/sidebar-stream-preview/sidebarStreamPreview';

interface SidebarStreamPreviewCardProps {
  avatarUrl: string;
  channelName: string;
  detail: string;
  position: SidebarPreviewPosition;
  previewUrl: string;
  viewerCount: string;
}

export function SidebarStreamPreviewCard({
  avatarUrl,
  channelName,
  detail,
  position,
  previewUrl,
  viewerCount,
}: SidebarStreamPreviewCardProps): React.JSX.Element {
  const [videoReady, setVideoReady] = useState(false);

  return (
    <div className="zenx-sidebar-stream-preview" style={{ left: position.left, top: position.top }} aria-hidden="true">
      <div className="zenx-sidebar-stream-preview-media">
        {avatarUrl ? <img src={avatarUrl} alt="" draggable={false} /> : null}
        {previewUrl ? (
          <video
            className={videoReady ? 'ready' : ''}
            src={previewUrl}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            onCanPlay={() => setVideoReady(true)}
            onError={() => setVideoReady(false)}
          />
        ) : null}
        <span>LIVE</span>
      </div>
      <div className="zenx-sidebar-stream-preview-details">
        {avatarUrl ? <img src={avatarUrl} alt="" draggable={false} /> : null}
        <div className="zenx-sidebar-stream-preview-info">
          <span>{channelName}</span>
          <small>{detail || 'Live now'}</small>
        </div>
        <div className="zenx-sidebar-stream-preview-viewers">
          <span />
          {viewerCount}
        </div>
      </div>
    </div>
  );
}

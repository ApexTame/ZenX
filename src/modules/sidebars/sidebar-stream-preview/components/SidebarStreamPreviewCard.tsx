import { getSidebarPlayerUrl } from '~/modules/sidebars/sidebar-stream-preview/sidebarStreamPreview';
import { useSidebarStreamPreview } from '~/modules/sidebars/sidebar-stream-preview/useSidebarStreamPreview';
import type { SidebarPreviewSnapshot } from '~/modules/sidebars/sidebar-stream-preview/useSidebarStreamPreview';

function SidebarStreamPreviewCard({ preview }: { preview: SidebarPreviewSnapshot }): React.JSX.Element {
  const { channel, position, audioEnabled } = preview;
  const { slug, profilePicture: avatarUrl, username: channelName, title: streamTitle } = channel;
  const viewerCount = channel.showViewCount
    ? Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(channel.viewerCount)
    : '';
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
          <span className="zenx-sidebar-stream-preview-title">
            {streamTitle === null ? '\u00a0' : streamTitle || 'Live now'}
          </span>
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

export function SidebarStreamPreview(): React.JSX.Element | null {
  const preview = useSidebarStreamPreview();
  return preview ? <SidebarStreamPreviewCard preview={preview} /> : null;
}

import { useEffect, useRef } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useStreamStats } from '~/modules/video/stream-stats/useStreamStats';
import { StreamStatGroup } from '~/modules/video/stream-stats/components/StreamStatGroup';

interface StreamStatsMenuProps {
  video: HTMLVideoElement;
  onClose: () => void;
}

export function StreamStatsMenu({ video, onClose }: StreamStatsMenuProps): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null);
  const stats = useStreamStats(video);
  useEffect(() => menuRef.current?.focus(), []);
  return (
    <div ref={menuRef} className="zenx-stream-stats-menu" role="dialog" aria-label="Stream stats" tabIndex={-1}>
      <div className="zenx-stream-stats-heading">
        <span>Stream stats</span>
        <button type="button" aria-label="Close stream stats" onClick={onClose}>
          <CloseIcon aria-hidden="true" />
        </button>
      </div>
      {stats.map((group) => (
        <StreamStatGroup key={group.title} {...group} />
      ))}
    </div>
  );
}

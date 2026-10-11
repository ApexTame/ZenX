import { useEffect } from 'react';
import type { RefObject } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useStreamStats } from '~/modules/stream-stats/useStreamStats';
import { StreamStatGroup } from '~/modules/stream-stats/components/StreamStatGroup';

interface StreamStatsMenuProps {
  menuRef: RefObject<HTMLDivElement | null>;
  video: HTMLVideoElement;
  onClose: () => void;
}

export function StreamStatsMenu({ menuRef, video, onClose }: StreamStatsMenuProps): React.JSX.Element {
  const stats = useStreamStats(video);
  useEffect(() => menuRef.current?.focus(), [menuRef]);
  return (
    <div ref={menuRef} className="zenx-stream-stats-menu" role="dialog" aria-label="Stream stats" tabIndex={-1}>
      <div className="zenx-stream-stats-heading">
        <span>Stream stats</span>
        <button type="button" aria-label="Close stream stats" onClick={onClose}>
          <CloseIcon aria-hidden="true" />
        </button>
      </div>
      <StreamStatGroup title="Video" rows={stats.video} />
      <StreamStatGroup title="Playback" rows={stats.playback} />
      <StreamStatGroup title="Player" rows={stats.player} />
    </div>
  );
}

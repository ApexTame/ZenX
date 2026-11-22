import FastForwardIcon from '~/assets/Icons/ModuleIcons/FastForwardIcon';

import { useVodHoldSpeed } from '~/modules/video/vod-hold-to-speed/useVodHoldSpeed';

export function VodHoldSpeedIndicator({
  player,
  video,
}: {
  player: HTMLElement;
  video: HTMLVideoElement;
}): React.JSX.Element | null {
  const speed = useVodHoldSpeed(player, video);
  if (speed === null) return null;
  return (
    <div className="zenx-vod-hold-speed" role="status" aria-label={`${speed} times speed`}>
      <span>{speed}x</span>
      <FastForwardIcon aria-hidden="true" />
    </div>
  );
}

import { useLayoutEffect } from 'react';
import { formatLatency, getLatencyTone } from '~/modules/video/latency/latency';
import type { LatencyPlacement } from '~/modules/video/latency/latency';
import { useLatency } from '~/modules/video/latency/useLatency';

interface LatencyProps {
  video: HTMLVideoElement;
  host: HTMLElement;
  placement: LatencyPlacement;
}

export function Latency({ video, host, placement }: LatencyProps): React.JSX.Element | null {
  const seconds = useLatency(video);
  const replacesTitle = placement === 'chat' && seconds !== null;

  useLayoutEffect(() => {
    if (!replacesTitle) return;
    host.setAttribute('data-zenx-latency-host', '');
    return (): void => host.removeAttribute('data-zenx-latency-host');
  }, [host, replacesTitle]);

  if (seconds === null) return null;
  const text = `Latency: ${formatLatency(seconds)}`;
  return (
    <span
      className="zenx-latency"
      data-placement={placement === 'player' ? 'player' : undefined}
      data-tone={getLatencyTone(seconds)}
      title={`${text} behind the live stream`}
    >
      <span>{text}</span>
    </span>
  );
}

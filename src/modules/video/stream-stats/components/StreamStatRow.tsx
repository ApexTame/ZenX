import type { StreamStat } from '~/modules/video/stream-stats/streamStats';

export function StreamStatRow({ label, value }: StreamStat): React.JSX.Element {
  return (
    <div className="zenx-stream-stats-row">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

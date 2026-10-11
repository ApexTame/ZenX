import { StreamStatRow } from '~/modules/stream-stats/components/StreamStatRow';
import type { StreamStat } from '~/modules/stream-stats/streamStats';

interface StreamStatGroupProps {
  title: string;
  rows: StreamStat[];
}

export function StreamStatGroup({ title, rows }: StreamStatGroupProps): React.JSX.Element {
  return (
    <div className="zenx-stream-stats-group" role="group" aria-label={title}>
      <span className="zenx-stream-stats-group-title">{title}</span>
      {rows.map((row) => (
        <StreamStatRow key={row.label} {...row} />
      ))}
    </div>
  );
}

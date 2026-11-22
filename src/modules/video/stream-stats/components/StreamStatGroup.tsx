import { StreamStatRow } from '~/modules/video/stream-stats/components/StreamStatRow';
import type { StreamStatsGroup } from '~/modules/video/stream-stats/streamStats';

export function StreamStatGroup({ title, rows }: StreamStatsGroup): React.JSX.Element {
  return (
    <div className="zenx-stream-stats-group" role="group" aria-label={title}>
      <span className="zenx-stream-stats-group-title">{title}</span>
      {rows.map((row) => (
        <StreamStatRow key={row.label} {...row} />
      ))}
    </div>
  );
}

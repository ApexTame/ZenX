import { useSyncExternalStore } from 'react';
import { EditorPanel } from '~/UI/EditorPanel';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { adBlockerStats, resetAdBlockerStats } from '../core/statsStore';
import type { AdBlockerHistoryRecord, AdBlockKind } from '../core/types';
import '~/assets/Scss/modules/ad-blocker-stats.scss';

const ActivityKindLabels: Record<AdBlockKind, string> = {
  live: 'Live ad segments blocked',
  vod: 'VOD ad segments blocked',
  endStream: 'End-screen ads blocked',
  banners: 'Banner ads blocked',
};

function formatDuration(seconds: number): string {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes ? `${minutes}m ${whole % 60}s` : `${whole}s`;
}

function formatTimestamp(occurredAt: number): string {
  return new Date(occurredAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SummaryMetric({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="zenx-ad-stats-card">
      <span className="zenx-ad-stats-value">{value}</span>
      <span>{label}</span>
    </div>
  );
}

function ActivityRow({ event }: { event: AdBlockerHistoryRecord }): React.JSX.Element {
  return (
    <div className="zenx-ad-stats-row">
      <span className="zenx-ad-stats-channel">{event.channel || 'Unknown channel'}</span>
      <span className="zenx-ad-stats-kind">
        {ActivityKindLabels[event.kind]}: {event.count.toLocaleString()}
        {event.seconds > 0 ? ` · ${formatDuration(event.seconds)}` : ''}
      </span>
      <time className="zenx-ad-stats-time" dateTime={new Date(event.occurredAt).toISOString()}>
        {formatTimestamp(event.occurredAt)}
      </time>
    </div>
  );
}

export function AdBlockerStatsEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const stats = useSyncExternalStore(adBlockerStats.subscribe, adBlockerStats.getSnapshot);
  const totalVideoSegments = stats.live + stats.vod;
  const totalPageAds = stats.banners + stats.endStream;
  const hasActivity = totalVideoSegments + totalPageAds > 0;

  return (
    <EditorPanel
      title="Ad blocker activity"
      description="Saved totals across tabs and refreshes. History keeps the latest 1,000 actions."
      actions={
        <button
          type="button"
          className="zenx-editor-button"
          disabled={stats.loading || (!hasActivity && stats.history.length === 0)}
          onClick={resetAdBlockerStats}
        >
          Clear saved activity
        </button>
      }
      onDone={onClose}
    >
      <div className="zenx-ad-stats-summary" role="group" aria-label="Blocking totals">
        <SummaryMetric label="Video ad segments blocked" value={totalVideoSegments.toLocaleString()} />
        <SummaryMetric label="Video ad time skipped" value={formatDuration(stats.seconds)} />
        <SummaryMetric label="Banner and end-screen ads" value={totalPageAds.toLocaleString()} />
      </div>

      {stats.loading ? (
        <span className="zenx-ad-stats-status" role="status">
          Loading saved activity…
        </span>
      ) : null}

      {stats.error ? (
        <span className="zenx-ad-stats-status" role="alert">
          {stats.error}
        </span>
      ) : null}

      {!stats.loading && !hasActivity && !stats.error ? (
        <span className="zenx-ad-stats-status">No saved blocking actions yet.</span>
      ) : null}

      {stats.history.length > 0 ? (
        <div className="zenx-ad-stats-section">
          <span className="zenx-ad-stats-heading">Recent activity</span>
          <div className="zenx-ad-stats-history">
            {stats.history.map((event) => (
              <ActivityRow key={event.id} event={event} />
            ))}
          </div>
        </div>
      ) : null}
    </EditorPanel>
  );
}

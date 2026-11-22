import { useSyncExternalStore } from 'react';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import { adBlockerStats, resetAdBlockerStats } from '~/modules/video/ad-blocker/adBlockerState';
import type { AdBlockerHistoryRecord } from '~/modules/video/ad-blocker/adBlockerState';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import '~/assets/Scss/modules/ad-blocker-stats.scss';

function durationLabel(seconds: number): string {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes ? `${minutes}m ${whole % 60}s` : `${whole}s`;
}

function AdBlockerSummaryStat({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="zenx-ad-summary-stat">
      <span className="zenx-ad-summary-value">{value}</span>
      <span>{label}</span>
    </div>
  );
}

function AdBlockerHistoryRow({ event }: { event: AdBlockerHistoryRecord }): React.JSX.Element {
  const labels = {
    live: 'Live ad segments blocked',
    vod: 'VOD ad segments blocked',
    endStream: 'End-screen ads blocked',
    banners: 'Banner ads blocked',
  };
  return (
    <div className="zenx-ad-history-row">
      <span className="zenx-ad-history-channel">{event.channel || 'Unknown channel'}</span>
      <span className="zenx-ad-history-kind">
        {labels[event.kind]}: {event.count.toLocaleString()}
        {event.seconds > 0 ? ` · ${durationLabel(event.seconds)}` : ''}
      </span>
      <time className="zenx-ad-history-time" dateTime={new Date(event.occurredAt).toISOString()}>
        {new Date(event.occurredAt).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </time>
    </div>
  );
}

export function AdBlockerStatsEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const stats = useSyncExternalStore(adBlockerStats.subscribe, adBlockerStats.getSnapshot);
  const hasStats = stats.live + stats.vod + stats.endStream + stats.banners > 0;

  return (
    <div className="zenx-editor-panel zenx-ad-stats-editor">
      <EditorHeading
        title="Ad blocker activity"
        description="Saved totals across tabs and refreshes. History keeps the latest 1,000 actions."
      />
      <div className="zenx-ad-summary" role="group" aria-label="Blocking totals">
        <AdBlockerSummaryStat label="Video ad segments blocked" value={(stats.live + stats.vod).toLocaleString()} />
        <AdBlockerSummaryStat label="Video ad time skipped" value={durationLabel(stats.seconds)} />
        <AdBlockerSummaryStat
          label="Banner and end-screen ads"
          value={(stats.banners + stats.endStream).toLocaleString()}
        />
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
      {!stats.loading && !hasStats && !stats.error ? (
        <span className="zenx-ad-stats-status">No saved blocking actions yet.</span>
      ) : null}
      {stats.history.length > 0 ? (
        <div className="zenx-ad-history">
          <span className="zenx-settings-option-name">Recent activity</span>
          {stats.history.map((event) => (
            <AdBlockerHistoryRow key={event.id} event={event} />
          ))}
        </div>
      ) : null}
      <EditorActions className="zenx-ad-stats-actions">
        <button
          type="button"
          className="zenx-settings-editor-button"
          disabled={stats.loading || (!hasStats && stats.history.length === 0)}
          onClick={resetAdBlockerStats}
        >
          Clear saved activity
        </button>
        <button type="button" className="zenx-settings-editor-button" onClick={onClose}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}

import { useSyncExternalStore } from 'react';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import { adBlockerStats, resetAdBlockerStats } from '~/modules/ad-blocker/adBlockerState';
import type { AdBlockerHistoryRecord } from '~/modules/ad-blocker/adBlockerState';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import '~/assets/Scss/modules/ad-blocker-stats.scss';

function AdBlockerStat({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description: string;
}): React.JSX.Element {
  return (
    <div className="zenx-settings-option">
      <div className="zenx-settings-option-label">
        <span className="zenx-settings-option-name">{label}</span>
        <span>{description}</span>
      </div>
      <span className="zenx-ad-stat-value">{value}</span>
    </div>
  );
}

function durationLabel(seconds: number): string {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes ? `${minutes}m ${whole % 60}s` : `${whole}s`;
}

function AdBlockerHistoryRow({ event }: { event: AdBlockerHistoryRecord }): React.JSX.Element {
  const labels = {
    live: 'Live sources replaced',
    vod: 'Video ad segments removed',
    endStream: 'End-screen players disabled',
    banners: 'Banner slots removed',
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
      <div className="zenx-settings-options">
        <AdBlockerStat
          label="Live sources replaced"
          value={stats.live.toLocaleString()}
          description="Live playback switched to an ad-free source."
        />
        <AdBlockerStat
          label="Video ad segments removed"
          value={stats.vod.toLocaleString()}
          description="Confirmed segments removed from video playlists."
        />
        <AdBlockerStat
          label="Video ad time removed"
          value={durationLabel(stats.seconds)}
          description="Combined duration of those removed segments."
        />
        <AdBlockerStat
          label="End-screen ad players disabled"
          value={stats.endStream.toLocaleString()}
          description="Ad players disabled after a stream ends."
        />
        <AdBlockerStat
          label="Banner slots removed"
          value={stats.banners.toLocaleString()}
          description="Native banner placements removed from the page."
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
      <span className="zenx-ad-stats-status">Actions and playlist segments are not a count of individual ads.</span>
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

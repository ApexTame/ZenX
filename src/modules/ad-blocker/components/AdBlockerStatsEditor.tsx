import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import { useAdBlockerStats } from '~/modules/ad-blocker/useAdBlockerStats';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import '~/assets/Scss/modules/ad-blocker-stats.scss';

interface AdBlockerStatProps {
  label: string;
  value: string;
  description: string;
}

function AdBlockerStat({ label, value, description }: AdBlockerStatProps): React.JSX.Element {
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
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes ? `${minutes}m ${wholeSeconds % 60}s` : `${wholeSeconds}s`;
}

export function AdBlockerStatsEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { stats, error, retry } = useAdBlockerStats();

  return (
    <div className="zenx-editor-panel zenx-ad-stats-editor">
      <EditorHeading title="Video ad totals" description="Saved across Kick channels." />
      {stats ? (
        <div className="zenx-settings-options">
          <AdBlockerStat
            label="Ad segments blocked"
            value={stats.segments.toLocaleString()}
            description="Confirmed pieces of video ads removed."
          />
          <AdBlockerStat
            label="Ad time removed"
            value={durationLabel(stats.seconds)}
            description="Combined length of those segments."
          />
        </div>
      ) : (
        <span className="zenx-ad-stats-status" role={error ? 'alert' : 'status'}>
          {error || 'Loading ad stats…'}
        </span>
      )}
      <EditorActions className="zenx-ad-stats-actions">
        {error ? (
          <button type="button" className="zenx-settings-editor-button" onClick={retry}>
            Retry
          </button>
        ) : null}
        <button type="button" className="zenx-settings-editor-button" onClick={onClose}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}

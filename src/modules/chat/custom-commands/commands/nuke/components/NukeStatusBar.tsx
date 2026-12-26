import { useEffect, useState } from 'react';
import { formatLocaleNumber } from '~/common/locale';
import { formatCountdown, formatTimeoutShort } from '../settings';
import type { NukeSnapshot, NukeWatchSnapshot } from '../types';

interface NukeStatusBarProps {
  snapshot: NukeSnapshot;
  onStop: (id: number | null) => void;
  onUndo: (id: number | null) => void;
  onCancelUndo?: () => void;
}

function formatActionTag(watch: NukeWatchSnapshot): string {
  if (watch.action === 'ban') return 'Ban';
  if (watch.action === 'delete') return 'Delete';
  return formatTimeoutShort(watch.timeoutMinutes);
}

export function NukeStatusBar({
  snapshot,
  onStop,
  onUndo,
  onCancelUndo,
}: NukeStatusBarProps): React.JSX.Element | null {
  const hasTimedWatch = snapshot.watches.some((watch) => watch.watchUntil > 0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!hasTimedWatch) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return (): void => window.clearInterval(timer);
  }, [hasTimedWatch]);

  if (!snapshot.watches.length && !snapshot.undoing) return null;

  return (
    <div className="zenx-nuke-bar" role="status" aria-live="polite">
      {snapshot.watches.map((watch) => {
        const remaining = watch.watchUntil - Math.max(now, watch.startedAt);
        return (
          <div key={watch.id} className="zenx-nuke-bar-row">
            <span className="zenx-nuke-bar-tag">{formatActionTag(watch)}</span>
            <span className="zenx-nuke-bar-pattern" title={watch.pattern}>
              #{watch.id} {watch.pattern}
            </span>
            <span className="zenx-nuke-bar-meta">
              {formatLocaleNumber(watch.succeeded)} hit
              {watch.pending > 0 && ` · ${formatLocaleNumber(watch.pending)} queued`}
              {remaining > 0 && ` · ${formatCountdown(remaining)}`}
              {watch.rateLimited && ' · pacing'}
            </span>
            <button
              type="button"
              className="zenx-nuke-bar-action"
              onClick={() => onStop(watch.id)}
              aria-label={`Stop nuke #${watch.id}`}
            >
              Stop
            </button>
          </div>
        );
      })}
      {snapshot.undoing && (
        <div className="zenx-nuke-bar-row">
          <span className="zenx-nuke-bar-tag">Undo</span>
          <span className="zenx-nuke-bar-pattern">Lifting restrictions…</span>
          <button type="button" className="zenx-nuke-bar-action" onClick={onCancelUndo}>
            Cancel
          </button>
        </div>
      )}
      {!snapshot.undoing && snapshot.watches.length > 1 && (
        <div className="zenx-nuke-bar-footer">
          <button type="button" className="zenx-nuke-bar-action" onClick={() => onStop(null)}>
            Stop all
          </button>
          {snapshot.undoStack[0] && (
            <button type="button" className="zenx-nuke-bar-action" onClick={() => onUndo(snapshot.undoStack[0]!.id)}>
              Undo #{snapshot.undoStack[0]!.id} ({formatLocaleNumber(snapshot.undoStack[0]!.count)})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

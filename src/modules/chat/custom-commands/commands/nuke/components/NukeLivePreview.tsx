import { useLayoutEffect, useSyncExternalStore } from 'react';
import { formatLocaleNumber } from '~/common/locale';
import { formatDurationShort, formatTimeoutShort } from '../settings';
import type { NukePreview, NukePreviewCounts } from '../types';

interface NukeLivePreviewProps {
  preview: NukePreview & { review: boolean; onDisplay: (counts: NukePreviewCounts | null) => void };
}

function formatPreviewAction(preview: NukePreview): string {
  const { action, timeoutMinutes } = preview.request;
  if (action === 'ban') return 'Ban';
  if (action === 'delete') return 'Delete';
  return `Timeout ${formatTimeoutShort(timeoutMinutes)}`;
}

export function NukeLivePreview({ preview }: NukeLivePreviewProps): React.JSX.Element {
  const counts = useSyncExternalStore(preview.subscribe, preview.getSnapshot);
  const { userCount, messageCount, protectedCount, sampleUsers } = counts;
  const { onDisplay } = preview;
  useLayoutEffect(() => {
    onDisplay(counts);
    return () => onDisplay(null);
  }, [counts, onDisplay]);

  const { pastSeconds, futureSeconds } = preview.request;
  const windowLabel =
    futureSeconds > 0
      ? `past ${formatDurationShort(pastSeconds)} + ${formatDurationShort(futureSeconds)} watch`
      : `past ${formatDurationShort(pastSeconds)}`;

  return (
    <div className="zenx-nuke-preview">
      <div className="zenx-nuke-preview-row">
        <span className="zenx-nuke-preview-badge">{formatPreviewAction(preview)}</span>
        <span className="zenx-nuke-preview-count">
          {formatLocaleNumber(userCount)} {userCount === 1 ? 'user' : 'users'} · {formatLocaleNumber(messageCount)}{' '}
          {messageCount === 1 ? 'msg' : 'msgs'}
        </span>
        <span className="zenx-nuke-preview-window">{windowLabel}</span>
      </div>
      {(sampleUsers.length > 0 || protectedCount > 0) && (
        <div className="zenx-nuke-preview-meta">
          {sampleUsers.length > 0 && <span>Targets: {sampleUsers.join(', ')}</span>}
          {protectedCount > 0 && <span>{formatLocaleNumber(protectedCount)} protected skipped</span>}
        </div>
      )}
      {preview.review && <span role="status">Check the action and targets, then press Enter again.</span>}
    </div>
  );
}

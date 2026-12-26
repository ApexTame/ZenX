import { useSyncExternalStore } from 'react';
import { readDrops, refreshDrops, subscribeDrops } from '~/modules/layout/auto-claim-drops/dropStore';
import { DropCampaignCard } from '~/modules/layout/auto-claim-drops/components/DropCampaignCard';
import { EditorPanel } from '~/UI/EditorPanel';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import '~/assets/Scss/modules/auto-claim-drops.scss';

export function DropsEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const drops = useSyncExternalStore(subscribeDrops, readDrops, readDrops);
  return (
    <EditorPanel
      title="Active Drops"
      description="Watch participating streams to earn rewards. Progress updates automatically."
      headerAction={
        <button
          type="button"
          className="zenx-editor-button"
          disabled={drops.loading}
          onClick={() => refreshDrops(true)}
        >
          {drops.loading ? 'Refreshing…' : 'Refresh'}
        </button>
      }
      actions={
        <a
          className="zenx-editor-button"
          href="https://kick.com/drops/campaigns"
          target="_blank"
          rel="noopener noreferrer"
        >
          Drops on Kick
        </a>
      }
      onDone={onClose}
    >
      {drops.error ? (
        <span className="zenx-drops-error" role="status">
          {drops.error}
        </span>
      ) : null}
      {!drops.ready ? (
        <span className="zenx-drops-empty" role="status">
          Loading Drops…
        </span>
      ) : !drops.error && !drops.campaigns.length ? (
        <span className="zenx-drops-empty">No active Drops right now.</span>
      ) : null}
      {drops.campaigns.map((campaign) => (
        <DropCampaignCard
          key={campaign.id}
          campaign={campaign}
          claimingId={drops.claimingId}
          claimErrors={drops.claimErrors}
        />
      ))}
    </EditorPanel>
  );
}

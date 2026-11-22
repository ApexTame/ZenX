import type { DropCampaign } from '~/types/drops';
import { DropRewardRow } from '~/modules/layout/auto-claim-drops/components/DropRewardRow';

interface DropCampaignCardProps {
  campaign: DropCampaign;
  claimingId: string | null;
  claimErrors: Record<string, string>;
}

export function DropCampaignCard({ campaign, claimingId, claimErrors }: DropCampaignCardProps): React.JSX.Element {
  const needsConnection = Boolean(campaign.connectUrl && !campaign.connected);
  return (
    <div className="zenx-drop-campaign">
      <div className="zenx-drop-campaign-heading">
        <div>
          <span>{campaign.name}</span>
          <span>
            {campaign.category || 'Kick Drops'} · Ends {new Date(campaign.endsAt).toLocaleDateString()}
          </span>
        </div>
        <a
          className="zenx-settings-editor-button"
          href={needsConnection ? campaign.connectUrl : campaign.watchUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {needsConnection ? 'Connect account' : 'Watch'}
        </a>
      </div>
      {campaign.rewards.map((reward) => (
        <DropRewardRow
          key={reward.id}
          reward={reward}
          claiming={claimingId === reward.id}
          needsConnection={needsConnection}
          error={claimErrors[reward.id]}
        />
      ))}
    </div>
  );
}

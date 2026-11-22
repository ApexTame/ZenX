import { formatDropWatchTime } from '~/modules/layout/auto-claim-drops/dropCampaigns';
import type { DropReward } from '~/types/drops';

interface DropRewardRowProps {
  reward: DropReward;
  claiming: boolean;
  needsConnection: boolean;
  error?: string;
}

export function DropRewardRow({ reward, claiming, needsConnection, error }: DropRewardRowProps): React.JSX.Element {
  const percentage = Math.floor(reward.progress * 100);
  const status = reward.claimed
    ? 'Claimed'
    : claiming
      ? 'Claiming…'
      : needsConnection
        ? 'Connect account'
        : percentage === 100
          ? 'Ready to claim'
          : `${percentage}%`;
  return (
    <div className="zenx-drop-reward">
      {reward.imageUrl ? <img src={reward.imageUrl} alt="" loading="lazy" /> : null}
      <div className="zenx-drop-reward-details">
        <div className="zenx-drop-reward-name">
          <span>{reward.name}</span>
          <span data-claimed={reward.claimed}>{status}</span>
        </div>
        <span className="zenx-drop-watch-time">Watch {formatDropWatchTime(reward.requiredMinutes)}</span>
        <div
          className="zenx-drop-progress"
          role="progressbar"
          aria-label={`${reward.name} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={reward.claimed ? 100 : percentage}
        >
          <span style={{ width: `${reward.claimed ? 100 : percentage}%` }} />
        </div>
        {error && !reward.claimed ? <span className="zenx-drops-error">{error}</span> : null}
      </div>
    </div>
  );
}

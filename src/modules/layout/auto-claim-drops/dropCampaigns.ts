import type { DropCampaign, DropReward } from '~/types/drops';

export const AutoClaimDropsSettingId = 'auto-claim-drops';

export function mergeDropProgress(
  campaigns: DropCampaign[],
  inventory: DropCampaign[],
  now = Date.now(),
): DropCampaign[] {
  const progress = new Map(inventory.map((campaign) => [campaign.id, campaign]));
  return campaigns
    .filter((campaign) => Date.parse(campaign.startsAt) <= now && Date.parse(campaign.endsAt) > now)
    .map((campaign) => {
      const current = progress.get(campaign.id);
      const rewards = new Map(current?.rewards.map((reward) => [reward.id, reward]));
      return {
        ...campaign,
        connected: current?.connected ?? false,
        rewards: campaign.rewards.map((reward) => {
          const progress = rewards.get(reward.id);
          return { ...reward, progress: progress?.progress ?? 0, claimed: progress?.claimed ?? false };
        }),
      };
    });
}

export function canClaimDrop(campaign: DropCampaign, reward: DropReward): boolean {
  return !reward.claimed && reward.progress === 1 && (!campaign.connectUrl || campaign.connected);
}

export function formatDropWatchTime(minutes: number): string {
  const total = Math.ceil(minutes);
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const remaining = total % 60;
  return `${hours} hr${remaining ? ` ${remaining} min` : ''}`;
}

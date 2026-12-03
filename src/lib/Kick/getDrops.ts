import { asRecord, readHttpsUrl } from '~/common/objects';
import { KickApi, kickJson, kickRequest } from '~/lib/Kick/request';
import type { DropCampaign, DropReward } from '~/types/drops';

const dropsApi = `${KickApi.webOrigin}/api/v1/drops`;

export function parseDropCampaigns(value: unknown): DropCampaign[] {
  if (!Array.isArray(value)) throw new Error('Kick returned incomplete Drop details.');
  return value.flatMap((entry): DropCampaign[] => {
    const campaign = asRecord(entry);
    if (
      typeof campaign?.id !== 'string' ||
      !campaign.id ||
      typeof campaign.name !== 'string' ||
      typeof campaign.starts_at !== 'string' ||
      typeof campaign.ends_at !== 'string' ||
      !Array.isArray(campaign.rewards)
    )
      return [];
    const category = asRecord(campaign.category);
    const duration = Math.floor((Date.parse(campaign.ends_at) - Date.parse(campaign.starts_at)) / 60_000);
    const rewards = campaign.rewards.flatMap((rewardEntry): DropReward[] => {
      const reward = asRecord(rewardEntry);
      if (
        typeof reward?.id !== 'string' ||
        !reward.id ||
        typeof reward.name !== 'string' ||
        typeof reward.required_units !== 'number' ||
        !Number.isFinite(reward.required_units) ||
        reward.required_units <= 0
      )
        return [];
      return [
        {
          id: reward.id,
          name: reward.name,
          imageUrl: readHttpsUrl(reward, 'image_url', 'https://ext.kick.com/') ?? '',
          requiredMinutes:
            Number.isFinite(duration) && duration > 0
              ? Math.min(reward.required_units, duration)
              : reward.required_units,
          progress:
            typeof reward.progress === 'number' &&
            Number.isFinite(reward.progress) &&
            typeof reward.claimed === 'boolean'
              ? Math.min(1, Math.max(0, reward.progress))
              : 0,
          claimed: reward.claimed === true,
        },
      ];
    });
    return [
      {
        id: campaign.id,
        name: campaign.name,
        category: typeof category?.name === 'string' ? category.name : '',
        startsAt: campaign.starts_at,
        endsAt: campaign.ends_at,
        watchUrl:
          typeof category?.slug === 'string'
            ? `https://kick.com/category/${encodeURIComponent(category.slug)}/drops`
            : 'https://kick.com/drops/campaigns',
        connectUrl: readHttpsUrl(campaign, 'connect_url', KickApi.origin) ?? '',
        connected: campaign.user_app_connected === true,
        rewards,
      },
    ];
  });
}

async function readCampaigns(path: string, signal: AbortSignal): Promise<DropCampaign[]> {
  const payload = await kickJson(`${dropsApi}/${path}`, {
    method: 'GET',
    auth: true,
    signal,
    errorLabel: 'Could not load Kick Drops',
  });
  return parseDropCampaigns(asRecord(payload)?.data);
}

export function getDropCampaigns(signal: AbortSignal): Promise<DropCampaign[]> {
  return readCampaigns('campaigns', signal);
}

export function getDropInventory(signal: AbortSignal): Promise<DropCampaign[]> {
  return readCampaigns('progress', signal);
}

export async function claimDrop(campaignId: string, rewardId: string, signal: AbortSignal): Promise<void> {
  await kickRequest(`${dropsApi}/claim`, {
    method: 'POST',
    auth: true,
    json: { campaign_id: campaignId, reward_id: rewardId },
    signal,
    errorLabel: 'Could not load Kick Drops',
  });
}

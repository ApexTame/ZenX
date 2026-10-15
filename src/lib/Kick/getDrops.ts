import { asRecord } from '~/common/objects';
import { waitForKickAuthorization } from '~/lib/Kick/request';
import type { DropCampaign, DropReward } from '~/types/drops';

function httpsUrl(value: unknown, base = 'https://kick.com'): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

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
    const rewards = campaign.rewards.flatMap((entry): DropReward[] => {
      const reward = asRecord(entry);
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
          imageUrl: httpsUrl(reward.image_url, 'https://ext.kick.com/'),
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
        connectUrl: httpsUrl(campaign.connect_url),
        connected: campaign.user_app_connected === true,
        rewards,
      },
    ];
  });
}

const dropsApi = 'https://web.kick.com/api/v1/drops';

async function requestDrops(path: string, options: RequestInit, signal: AbortSignal): Promise<Response> {
  const authorization = await waitForKickAuthorization(3_000, signal);
  const response = await fetch(`${dropsApi}/${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(authorization ? { Authorization: authorization } : {}),
    },
    signal,
  });
  if (!response.ok) throw new Error(`Could not load Kick Drops (${response.status}).`);
  return response;
}

async function readCampaigns(path: string, signal: AbortSignal): Promise<DropCampaign[]> {
  const response = await requestDrops(path, { method: 'GET' }, signal);
  return parseDropCampaigns(asRecord(await response.json())?.data);
}

export function getDropCampaigns(signal: AbortSignal): Promise<DropCampaign[]> {
  return readCampaigns('campaigns', signal);
}

export function getDropInventory(signal: AbortSignal): Promise<DropCampaign[]> {
  return readCampaigns('progress', signal);
}

export async function claimDrop(campaignId: string, rewardId: string, signal: AbortSignal): Promise<void> {
  await requestDrops(
    'claim',
    {
      method: 'POST',
      body: JSON.stringify({ campaign_id: campaignId, reward_id: rewardId }),
    },
    signal,
  );
}

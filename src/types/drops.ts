export interface DropReward {
  id: string;
  name: string;
  imageUrl: string;
  requiredMinutes: number;
  progress: number;
  claimed: boolean;
}

export interface DropCampaign {
  id: string;
  name: string;
  category: string;
  startsAt: string;
  endsAt: string;
  watchUrl: string;
  connectUrl: string;
  connected: boolean;
  rewards: DropReward[];
}

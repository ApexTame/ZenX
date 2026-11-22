import { defineModule } from '~/modules/moduleDefinition';
import { startAutoClaimDailyRewards } from '~/modules/layout/auto-claim-daily-rewards/autoClaimDailyRewards';

export default defineModule('auto-claim-daily-rewards', ['Layout', 'Autoclaim'], {
  label: 'Auto Claim Daily Rewards',
  description: 'Automatically claims daily rewards when they are ready.',
  start: startAutoClaimDailyRewards,
});

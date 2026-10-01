import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startAutoClaimDailyRewards } from '~/modules/auto-claim-daily-rewards/autoClaimDailyRewards';

export const ModuleId = 'auto-claim-daily-rewards';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Autoclaim'],
  label: 'Auto Claim Daily Rewards',
  description: 'Automatically claims daily rewards when they are ready.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startAutoClaimDailyRewards() : undefined),
});

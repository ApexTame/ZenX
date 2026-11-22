import { defineModules, editor, toggle } from '~/modules/moduleDefinition';
import { AutoClaimDropsSettingId } from '~/modules/layout/auto-claim-drops/dropCampaigns';
import { startAutoClaimDrops } from '~/modules/layout/auto-claim-drops/dropStore';
import { DropsEditor } from '~/modules/layout/auto-claim-drops/components/DropsEditor';

export default defineModules(['Layout', 'Autoclaim'], {
  [AutoClaimDropsSettingId]: toggle({
    label: 'Auto Claim Drops',
    description: 'Claims earned Drops automatically while Kick is open.',
    start: startAutoClaimDrops,
  }),
  'auto-claim-drops-editor': editor({
    label: 'Drops',
    description: 'View active campaigns, reward progress and claim status.',
    buttonLabel: 'View Drops',
    editor: DropsEditor,
  }),
});

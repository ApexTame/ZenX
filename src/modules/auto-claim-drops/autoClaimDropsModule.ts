import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { AutoClaimDropsSettingId } from '~/modules/auto-claim-drops/dropCampaigns';
import { startAutoClaimDrops } from '~/modules/auto-claim-drops/dropStore';
import { DropsEditor } from '~/modules/auto-claim-drops/components/DropsEditor';

const category: [number, string] = [Categorys.Layout, 'Autoclaim'];

export const Modules = {
  [AutoClaimDropsSettingId]: DefineModule('TOGGLE', {
    category,
    label: 'Auto Claim Drops',
    description: 'Claims earned Drops automatically while Kick is open.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? startAutoClaimDrops() : undefined),
  }),
  'auto-claim-drops-editor': DefineModule('EDITOR', {
    category,
    label: 'Drops',
    description: 'View active campaigns, reward progress and claim status.',
    buttonLabel: 'View Drops',
    editor: DropsEditor,
  }),
};

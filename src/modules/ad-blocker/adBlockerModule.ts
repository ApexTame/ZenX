import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { getAdBlockerController } from '~/modules/ad-blocker/adBlockerPlayback';
import { AdBlockerSettingId } from '~/modules/ad-blocker/adBlockerConfig';
import { AdBlockerWarning } from '~/modules/ad-blocker/adBlockerPermissions';

export const ModuleId = AdBlockerSettingId;

const controller = typeof window === 'undefined' ? null : getAdBlockerController(window);

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'AdBlocker'],
  label: 'AdBlocker',
  description: 'Blocks display and in-stream ads across Kick.',
  defaultValue: false,
  enableWarning: AdBlockerWarning,
  effect: (enabled): void => controller?.setEnabled(enabled),
});

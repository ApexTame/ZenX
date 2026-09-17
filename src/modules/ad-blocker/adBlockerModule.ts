import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { createAdBlockerController } from '~/modules/ad-blocker/adBlocker';
import { AdBlockerSettingId } from '~/modules/ad-blocker/adBlockerRules';

export const ModuleId = AdBlockerSettingId;

const controller = typeof window === 'undefined' ? null : createAdBlockerController(window);

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Player'],
  label: 'AdBlocker',
  description: 'Blocks display and in-stream ads across Kick.',
  defaultValue: false,
  enableWarning: {
    title: 'Warning',
    description: "Adblocker violates Kick's Terms of Service, whether it comes from ZenX or another Adblocker.",
    note: 'ZenX uses browser network rules and alternate video sources. if enabled tabs will be Refresh once.',
    confirmLabel: 'Enable',
  },
  effect: (enabled): void => controller?.setEnabled(enabled),
});

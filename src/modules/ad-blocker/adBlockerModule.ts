import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { getAdBlockerController } from '~/modules/ad-blocker/adBlockerPlayback';
import { AdBlockerSettingId } from '~/modules/ad-blocker/adBlockerConfig';
import { AdBlockerWarning } from '~/modules/ad-blocker/adBlockerPermissions';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { mountAdBlockerNotice } from '~/modules/ad-blocker/mountAdBlockerNotice';

export const ModuleId = AdBlockerSettingId;

const controller = typeof window === 'undefined' ? null : getAdBlockerController(window);

const noticeSettingId = 'ad-blocker-notice';
const category: [number, string] = [Categorys.Video, 'AdBlocker'];

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category,
    label: 'AdBlocker',
    description: 'Blocks display and in-stream ads across Kick.',
    defaultValue: false,
    enableWarning: AdBlockerWarning,
    effect: (enabled): (() => void) | undefined => {
      controller?.setEnabled(enabled);
      if (!enabled || !controller) return;
      let unmount: (() => void) | undefined;
      const synchronizeNotice = (): void => {
        if (readModuleSetting(noticeSettingId) !== false) {
          unmount ??= mountAdBlockerNotice(controller);
        } else {
          unmount?.();
          unmount = undefined;
        }
      };
      synchronizeNotice();
      const unsubscribe = subscribeModuleSetting(noticeSettingId, synchronizeNotice);
      return (): void => {
        unsubscribe();
        unmount?.();
      };
    },
  }),
  [noticeSettingId]: DefineModule('TOGGLE', {
    category,
    label: 'Blocking Notice',
    description: 'Shows a brief notice in the player when video ads are blocked.',
    defaultValue: true,
    disabledIf: { setting: ModuleId, equals: false },
  }),
};

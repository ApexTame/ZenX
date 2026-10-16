import { Categorys } from '~/app/settings/settings';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { getAdBlockerController } from '~/modules/ad-blocker/adBlocker';
import { AdBlockerEnableWarning, AdBlockerSettingId } from '~/modules/ad-blocker/adBlockerConfig';
import { mountAdBlockerNotice } from '~/modules/ad-blocker/components/AdBlockerNotice';
import { AdBlockerStatsEditor } from '~/modules/ad-blocker/components/AdBlockerStatsEditor';
import { blockNativeAds } from '~/modules/ad-blocker/blockNativeAds';
import { DefineModule } from '~/modules/moduleDefinition';

export const ModuleId = AdBlockerSettingId;
const category: [number, string] = [Categorys.Video, 'AdBlocker'];
const noticeId = 'ad-blocker-notice';
const controller = typeof window === 'undefined' ? null : getAdBlockerController(window);

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category,
    label: 'AdBlocker',
    description: 'Blocks live and VOD ads, banners, and the end-of-stream ad screen.',
    defaultValue: false,
    enableWarning: AdBlockerEnableWarning,
    effect: (enabled) => {
      if (!controller) return;
      controller.setEnabled(enabled);
      if (!enabled) return;
      const restoreAds = blockNativeAds();
      let removeNotice: (() => void) | undefined;
      const updateNotice = (): void => {
        removeNotice?.();
        removeNotice = readModuleSetting(noticeId) === false ? undefined : mountAdBlockerNotice(controller);
      };
      const unsubscribe = subscribeModuleSetting(noticeId, updateNotice);
      updateNotice();
      return (): void => {
        unsubscribe();
        removeNotice?.();
        restoreAds();
        controller.setEnabled(false);
      };
    },
  }),
  [noticeId]: DefineModule('TOGGLE', {
    category,
    label: 'Blocking Notice',
    description: 'Briefly shows when video ad segments are blocked.',
    defaultValue: true,
    disabledIf: { setting: ModuleId, equals: false },
  }),
  'ad-blocker-stats': DefineModule('EDITOR', {
    category,
    label: 'Ad Stats',
    description: 'View blocked video ad segments and time removed.',
    buttonLabel: 'View',
    editor: AdBlockerStatsEditor,
  }),
};

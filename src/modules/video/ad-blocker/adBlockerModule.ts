import { defineModules, editor, text, toggle } from '~/modules/moduleDefinition';
import { getAdBlockerController } from './adBlocker';
import { AdBlockerStatsEditor } from './components/AdBlockerStatsEditor';
import { AdBlockerWhitelist } from './components/AdBlockerWhitelist';
import { AdBlockerSettingIds as ids } from './core/types';

const controller = typeof window === 'undefined' ? null : getAdBlockerController(window);
const refresh = (): void => controller?.refresh();
const controlledByMasterToggle = { setting: ids.all, equals: true };

const multipleBlockerWarning = {
  title: 'Use one adblocker on Kick',
  description: 'Disable other adblockers on Kick before enabling ZenX. Running several can cause playback problems.',
  confirmLabel: 'Enable',
  acceptedSetting: ids.warningAccepted,
};

export default defineModules(['Video', 'AdBlocker'], {
  [ids.all]: toggle({
    label: 'AdBlocker',
    description: 'Block all ad types. Allowed channels always keep their ads.',
    enableWarning: multipleBlockerWarning,
    effect: () => controller?.start(),
  }),
  [ids.live]: toggle({
    label: 'Live Ads',
    description: 'Block pre-rolls and scheduled ad breaks on live streams.',
    disabledIf: controlledByMasterToggle,
    enableWarning: multipleBlockerWarning,
    effect: refresh,
  }),
  [ids.vod]: toggle({
    label: 'VOD Ads',
    description: 'Block video ads in past broadcasts.',
    disabledIf: controlledByMasterToggle,
    enableWarning: multipleBlockerWarning,
    effect: refresh,
  }),
  [ids.endStream]: toggle({
    label: 'End-of-Stream Ads',
    description: 'Remove the ad player shown when a stream ends.',
    disabledIf: controlledByMasterToggle,
    effect: refresh,
  }),
  [ids.banners]: toggle({
    label: 'Banner Ads',
    description: 'Remove banner ad placements from Kick.',
    disabledIf: controlledByMasterToggle,
    effect: refresh,
  }),
  [ids.notice]: toggle({
    label: 'Blocking Notice',
    description: 'Briefly show when video ads are blocked.',
    defaultValue: true,
    effect: refresh,
  }),
  [ids.whitelist]: text({
    label: 'Allowed Channels',
    description: 'Allow ads on selected channels.',
    defaultValue: '[]',
    input: AdBlockerWhitelist,
    effect: refresh,
  }),
  [ids.stats]: editor({
    label: 'Ad Stats',
    description: 'View saved blocking totals and recent activity.',
    buttonLabel: 'View',
    editor: AdBlockerStatsEditor,
  }),
});

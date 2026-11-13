import { Categorys } from '~/app/settings/settings';
import { getAdBlockerController } from './adBlocker';
import { AdBlockerSettingIds } from './adBlockerState';
import { AdBlockerStatsEditor } from './components/AdBlockerStatsEditor';
import { AdBlockerWhitelist } from './components/AdBlockerWhitelist';
import { DefineModule } from '~/modules/moduleDefinition';

const category: [number, string] = [Categorys.Video, 'AdBlocker'];
const ids = AdBlockerSettingIds;
const controller = typeof window === 'undefined' ? null : getAdBlockerController(window);
const refresh = (): void => controller?.refresh();
const individual = { setting: ids.all, equals: true };
const warning = {
  title: 'Use one adblocker on Kick',
  description: 'Disable other adblockers on Kick before enabling ZenX. Running several can cause playback problems.',
  confirmLabel: 'Enable',
  acceptedSetting: 'ad-blocker-warning-accepted',
};

export const Modules = {
  [ids.all]: DefineModule('TOGGLE', {
    category,
    label: 'AdBlocker',
    description: 'Block all ad types. Allowed channels always keep their ads.',
    defaultValue: false,
    enableWarning: warning,
    effect: () => controller?.start(),
  }),
  [ids.live]: DefineModule('TOGGLE', {
    category,
    label: 'Live Ads',
    description: 'Block pre-rolls and scheduled ad breaks on live streams.',
    defaultValue: false,
    disabledIf: individual,
    enableWarning: warning,
    effect: refresh,
  }),
  [ids.vod]: DefineModule('TOGGLE', {
    category,
    label: 'VOD Ads',
    description: 'Block video ads in past broadcasts.',
    defaultValue: false,
    disabledIf: individual,
    enableWarning: warning,
    effect: refresh,
  }),
  [ids.endStream]: DefineModule('TOGGLE', {
    category,
    label: 'End-of-Stream Ads',
    description: 'Remove the ad player shown when a stream ends.',
    defaultValue: false,
    disabledIf: individual,
    effect: refresh,
  }),
  [ids.banners]: DefineModule('TOGGLE', {
    category,
    label: 'Banner Ads',
    description: 'Remove banner ad placements from Kick.',
    defaultValue: false,
    disabledIf: individual,
    effect: refresh,
  }),
  [ids.notice]: DefineModule('TOGGLE', {
    category,
    label: 'Blocking Notice',
    description: 'Briefly show when video ads are blocked.',
    defaultValue: true,
    effect: refresh,
  }),
  [ids.whitelist]: DefineModule('TEXT', {
    category,
    label: 'Allowed Channels',
    description: 'Allow ads on selected channels.',
    defaultValue: '[]',
    input: AdBlockerWhitelist,
    effect: refresh,
  }),
  'ad-blocker-stats': DefineModule('EDITOR', {
    category,
    label: 'Ad Stats',
    description: 'View saved blocking totals and recent activity.',
    buttonLabel: 'View',
    editor: AdBlockerStatsEditor,
  }),
};

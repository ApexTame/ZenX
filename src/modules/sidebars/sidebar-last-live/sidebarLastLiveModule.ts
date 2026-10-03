import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebarLastLive } from '~/modules/sidebars/sidebar-last-live/mountSidebarLastLive';
import {
  SidebarLastLiveFormatSettingId,
  SidebarLastLiveSettingId,
} from '~/modules/sidebars/sidebar-last-live/lastLiveTime';

const category: [number, string] = [Categorys.Layout, 'Sidebar'];

export const Modules = {
  [SidebarLastLiveSettingId]: DefineModule('TOGGLE', {
    category,
    label: 'Show Last Live',
    description: 'Shows when offline sidebar channels last streamed.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountSidebarLastLive() : undefined),
  }),
  [SidebarLastLiveFormatSettingId]: DefineModule('SELECT', {
    category,
    label: 'Last Live Format',
    description: 'Choose how the last stream time appears.',
    defaultValue: 'relative',
    disabledIf: { setting: SidebarLastLiveSettingId, equals: false },
    options: [
      { label: 'Time Ago', value: 'relative', description: 'Minutes, hours, days, weeks, months, or years ago.' },
      { label: 'Date', value: 'date', description: 'The last stream date in your local date format.' },
    ],
  }),
};

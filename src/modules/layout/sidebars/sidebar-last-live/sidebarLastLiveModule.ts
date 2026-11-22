import { defineModule, select } from '~/modules/moduleDefinition';
import { mountSidebarLastLive } from '~/modules/layout/sidebars/sidebar-last-live/mountSidebarLastLive';
import {
  SidebarLastLiveFormatSettingId,
  SidebarLastLiveSettingId,
} from '~/modules/layout/sidebars/sidebar-last-live/lastLiveTime';

export default defineModule(SidebarLastLiveSettingId, ['Layout', 'Sidebar'], {
  label: 'Show Last Live',
  description: 'Shows when offline sidebar channels last streamed.',
  start: mountSidebarLastLive,
  children: {
    [SidebarLastLiveFormatSettingId]: select({
      label: 'Last Live Format',
      description: 'Choose how the last stream time appears.',
      defaultValue: 'relative',
      options: [
        { label: 'Time Ago', value: 'relative', description: 'Minutes, hours, days, weeks, months, or years ago.' },
        { label: 'Date', value: 'date', description: 'The last stream date in your local date format.' },
      ],
    }),
  },
});

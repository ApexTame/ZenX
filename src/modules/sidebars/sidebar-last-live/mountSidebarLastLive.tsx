import { mountComponent } from '~/modules/mountComponent';
import { SidebarLastLiveChannels } from '~/modules/sidebars/sidebar-last-live/components/SidebarLastLive';

export function mountSidebarLastLive(): () => void {
  return mountComponent(document.body, <SidebarLastLiveChannels />).unmount;
}

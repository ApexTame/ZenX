import { mountComponent } from '~/modules/mountComponent';
import { SidebarFollowingFeature } from '~/modules/sidebar-following-tools/SidebarFollowingFeature';

export function mountSidebarFollowingSearch(): () => void {
  return mountComponent(document.body, <SidebarFollowingFeature />).unmount;
}

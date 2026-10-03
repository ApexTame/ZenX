import { mountComponent } from '~/modules/mountComponent';
import { SidebarFollowingFeature } from '~/modules/sidebars/sidebar-following-tools/components/SidebarFollowingFeature';

export function mountSidebarFollowingSearch(): () => void {
  return mountComponent(document.body, <SidebarFollowingFeature />).unmount;
}

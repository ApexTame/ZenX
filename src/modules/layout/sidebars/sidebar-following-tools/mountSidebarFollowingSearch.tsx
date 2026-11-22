import { mountComponent } from '~/modules/mountComponent';
import { mountSidebar } from '~/modules/layout/sidebars/mountSidebar';
import { SidebarFollowingFeature } from '~/modules/layout/sidebars/sidebar-following-tools/components/SidebarFollowingFeature';

export function mountSidebarFollowingSearch(): () => void {
  const stopSidebar = mountSidebar('search');
  const search = mountComponent(document.body, <SidebarFollowingFeature />);
  return (): void => {
    search.unmount();
    stopSidebar();
  };
}

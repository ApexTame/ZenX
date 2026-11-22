import { mountComponent } from '~/modules/mountComponent';
import { SidebarStreamPreview } from '~/modules/layout/sidebars/sidebar-stream-preview/components/SidebarStreamPreviewCard';

export function mountSidebarStreamPreview(): () => void {
  return mountComponent(document.body, <SidebarStreamPreview />).unmount;
}

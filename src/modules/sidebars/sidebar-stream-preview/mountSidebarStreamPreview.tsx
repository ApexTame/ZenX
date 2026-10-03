import { mountComponent } from '~/modules/mountComponent';
import { SidebarStreamPreview } from '~/modules/sidebars/sidebar-stream-preview/components/SidebarStreamPreviewCard';

export function mountSidebarStreamPreview(): () => void {
  return mountComponent(document.body, <SidebarStreamPreview />).unmount;
}

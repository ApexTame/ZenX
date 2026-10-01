import { mountComponent } from '~/modules/mountComponent';
import { SidebarStreamPreview } from '~/modules/sidebar-stream-preview/SidebarStreamPreviewCard';

export function mountSidebarStreamPreview(): () => void {
  return mountComponent(document.body, <SidebarStreamPreview />).unmount;
}

import { mountComponent } from '~/modules/mountComponent';
import type { MountedComponent } from '~/modules/mountComponent';
import { Sidebar } from '~/modules/layout/sidebars/components/Sidebar';

type SidebarFeature = 'tabs' | 'sort' | 'favorites' | 'search' | 'expand';
const features = new Set<SidebarFeature>();
let mounted: MountedComponent | null = null;

export function mountSidebar(feature: SidebarFeature): () => void {
  features.add(feature);
  mounted ??= mountComponent(null, <Sidebar />);
  return (): void => {
    features.delete(feature);
    if (features.size) return;
    mounted?.unmount();
    mounted = null;
  };
}

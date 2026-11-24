import { mountComponent } from '~/modules/mountComponent';
import type { MountedComponent } from '~/modules/mountComponent';
import { acquireSidebarReadyGate } from '~/modules/layout/sidebars/core/sidebarStore';
import type { SidebarFeature } from '~/modules/layout/sidebars/core/sidebarTypes';
import { SidebarRuntime } from '~/modules/layout/sidebars/following/components/SidebarRuntime';

const activeFeatures = new Set<SidebarFeature>();
let mountedRuntime: MountedComponent | null = null;
let releaseReadyGate: (() => void) | null = null;

export function acquireSidebarFeature(feature: SidebarFeature): () => void {
  activeFeatures.add(feature);
  releaseReadyGate ??= acquireSidebarReadyGate();
  mountedRuntime ??= mountComponent(null, <SidebarRuntime />);

  let released = false;
  return (): void => {
    if (released) return;
    released = true;
    activeFeatures.delete(feature);
    if (activeFeatures.size) return;
    mountedRuntime?.unmount();
    mountedRuntime = null;
    releaseReadyGate?.();
    releaseReadyGate = null;
  };
}

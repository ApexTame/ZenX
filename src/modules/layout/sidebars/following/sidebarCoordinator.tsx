import { mountComponent } from '~/modules/mountComponent';
import type { MountedComponent } from '~/modules/mountComponent';
import { acquireSidebarReadyGate } from '~/modules/layout/sidebars/core/sidebarStore';
import { SidebarRuntime } from '~/modules/layout/sidebars/following/components/SidebarRuntime';

let activeFeatures = 0;
let mountedRuntime: MountedComponent | null = null;
let releaseReadyGate: (() => void) | null = null;

export function acquireSidebarFeature(): () => void {
  releaseReadyGate ??= acquireSidebarReadyGate();
  mountedRuntime ??= mountComponent(null, <SidebarRuntime />);
  activeFeatures += 1;

  let released = false;
  return (): void => {
    if (released) return;
    released = true;
    activeFeatures -= 1;
    if (activeFeatures > 0) return;
    mountedRuntime?.unmount();
    mountedRuntime = null;
    releaseReadyGate?.();
    releaseReadyGate = null;
  };
}

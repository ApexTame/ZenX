import type { ReactNode } from 'react';
import { findReactComponent, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import { findNativeFollowing } from '~/modules/sidebars/nativeSidebar';
import type { NativeFollowing } from '~/modules/sidebars/nativeSidebar';
import { NativeBetterSidebar } from '~/modules/sidebars/better-sidebar/components/NativeBetterSidebar';

export function mountBetterSidebar(): () => void {
  return watchReactComponents<{ enabled?: boolean }, NativeFollowing>({
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || typeof fiber.memoizedProps?.enabled !== 'boolean') return null;
      const section = findReactComponent((child) => child.type === 'section', fiber);
      const sidebar = section && findNativeFollowing(section);
      return sidebar?.owner === fiber ? { key: 'following', data: sidebar } : null;
    },
    hook: (_fiber, sidebar) => {
      let component: NativeBetterSidebar | null = null;
      let active = true;
      let restoreLimit: (() => void) | null = null;
      const restoreRowLimit = (): void => {
        restoreLimit?.();
        restoreLimit = null;
      };
      const restore = patchReactRenderer(
        sidebar.owner,
        (original) =>
          function (props) {
            const children = original.call(this, props) as ReactNode;
            return active ? (
              <NativeBetterSidebar
                ref={(instance) => {
                  component = instance;
                }}
                containerType={sidebar.fiber.elementType}
                initialExpanded={sidebar.host.getBoundingClientRect().width >= 100}
                restoreRowLimit={restoreRowLimit}
              >
                {children}
              </NativeBetterSidebar>
            ) : (
              children
            );
          },
      );
      sidebar.refresh((restore) => {
        restoreLimit = restore;
      });
      return (): void => {
        active = false;
        component?.dispose();
        restore();
        restoreRowLimit();
      };
    },
  });
}

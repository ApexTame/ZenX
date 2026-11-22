import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { patchReactRenderer } from '~/composables/UseReactHook';
import type { NativeFollowing } from '~/modules/layout/sidebars/nativeSidebar';
import { NativeSidebarView } from '~/modules/layout/sidebars/components/NativeSidebarView';
import type { SidebarView } from '~/modules/layout/sidebars/components/NativeSidebarView';
import { findNativeFollowingQuery } from '~/modules/layout/sidebars/sidebar-following-tools/nativeFollowingQuery';
import { setSidebarTab, toggleSidebarSort } from '~/modules/layout/sidebars/sidebarState';

function mountRenderer(following: NativeFollowing) {
  const initialLimit = following.rowLimit();
  let component: NativeSidebarView | null = null;
  let view: SidebarView | null = null;
  let active = true;
  let restoreLimit: (() => void) | null = null;
  const restoreRowLimit = (): void => {
    const restore = restoreLimit;
    restoreLimit = null;
    restore?.();
  };
  const restore = patchReactRenderer(
    following.owner,
    (original) =>
      function (props) {
        const children = original.call(this, props) as ReactNode;
        return active ? (
          <NativeSidebarView
            key="zenx-sidebar"
            ref={(instance) => {
              component = instance;
            }}
            containerType={following.fiber.elementType}
            initialView={view}
            initialLimit={initialLimit}
            restoreRowLimit={restoreRowLimit}
            onSelectTab={setSidebarTab}
            onToggleSort={toggleSidebarSort}
            onSetLimit={following.setRowLimit}
            onRetry={() => view?.retry()}
          >
            {children}
          </NativeSidebarView>
        ) : (
          children
        );
      },
  );
  // During loading, Kick's query supplies the next render. Only an already loaded list needs refreshing.
  if (findNativeFollowingQuery(following.owner)?.getCurrentResult().isSuccess)
    following.refresh((restore) => {
      restoreLimit = restore;
    });
  return {
    update: (next: SidebarView): void => {
      view = next;
      component?.update(next);
    },
    dispose: (): void => {
      active = false;
      restore();
      restoreRowLimit();
      component?.dispose();
      component = null;
    },
  };
}

export function useNativeSidebarRenderer(following: NativeFollowing | null, view: SidebarView): void {
  const renderer = useRef<ReturnType<typeof mountRenderer> | null>(null);
  useLayoutEffect(() => {
    if (!following) return;
    const mount = mountRenderer(following);
    renderer.current = mount;
    return (): void => {
      mount.dispose();
      if (renderer.current === mount) renderer.current = null;
    };
  }, [following]);
  useLayoutEffect(() => {
    renderer.current?.update(view);
  }, [view, following]);
}

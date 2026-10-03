import { isValidElement } from 'react';
import { patchReactRenderer } from '~/composables/UseReactHook';
import type { NativeSidebar } from '~/modules/sidebars/sidebar-favorites/nativeSidebar';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/sidebar-favorites/nativeSidebar';
import { NativeSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import type { SidebarFavoritesView } from '~/modules/sidebars/sidebar-favorites/components/NativeSidebarFavorites';

export function mountNativeSidebarFavorites(sidebar: NativeSidebar) {
  let component: NativeSidebarFavorites | null = null;
  let view: SidebarFavoritesView = { settings: { channels: [], groups: [] }, channels: new Map(), error: false };
  let restoreLimit: (() => void) | null = null;
  const restoreRowLimit = (): void => {
    restoreLimit?.();
    restoreLimit = null;
  };
  const restore = patchReactRenderer(
    sidebar.fiber,
    (original) =>
      function (props) {
        const result = original.call(this, props);
        if (!isValidElement<Record<string, unknown>>(result)) return result;
        return replaceNativeSidebarChildren(
          result,
          <>
            <NativeSidebarFavorites
              key="zenx-sidebar-favorites"
              ref={(instance) => {
                component = instance;
              }}
              sidebar={sidebar}
              initialView={view}
              restoreRowLimit={restoreRowLimit}
            />
            {result.props.children as React.ReactNode}
          </>,
        );
      },
  );
  sidebar.refresh((restore) => {
    restoreLimit = restore;
  });
  return {
    render: (next: SidebarFavoritesView): void => {
      view = next;
      component?.setState({ view });
    },
    unmount: (): void => {
      restore();
      restoreRowLimit();
      if (component) {
        component.setState({ view: null });
        sidebar.refresh((restore) => {
          restoreLimit = restore;
        });
      }
      component = null;
    },
  };
}

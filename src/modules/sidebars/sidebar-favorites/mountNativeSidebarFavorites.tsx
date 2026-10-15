import { isValidElement } from 'react';
import { patchReactRenderer } from '~/composables/UseReactHook';
import type { NativeSidebar } from '~/modules/sidebars/nativeSidebar';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';
import { NativeSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import type { SidebarFavoritesView } from '~/modules/sidebars/sidebar-favorites/components/NativeSidebarFavorites';
import type { FollowedChannel } from '~/types/channel';

export function mountNativeSidebarFavorites(sidebar: NativeSidebar) {
  let component: NativeSidebarFavorites | null = null;
  let active = true;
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
        if (!active || !isValidElement<Record<string, unknown>>(result)) return result;
        return replaceNativeSidebarChildren(
          result,
          <NativeSidebarFavorites
            key="zenx-sidebar-favorites"
            ref={(instance) => {
              component = instance;
            }}
            sidebar={sidebar}
            initialView={view}
            nativeChannels={Reflect.get(props, 'zenxFollowingChannels') as FollowedChannel[] | undefined}
            restoreRowLimit={restoreRowLimit}
          >
            {result.props.children as React.ReactNode}
          </NativeSidebarFavorites>,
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
      active = false;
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

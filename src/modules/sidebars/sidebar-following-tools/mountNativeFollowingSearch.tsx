import type { ReactNode } from 'react';
import { patchReactRenderer } from '~/composables/UseReactHook';
import type { NativeFollowing } from '~/modules/sidebars/nativeSidebar';
import { NativeFollowingSearch } from '~/modules/sidebars/sidebar-following-tools/components/NativeFollowingSearch';

export function mountNativeFollowingSearch(sidebar: NativeFollowing, initialSearching: boolean) {
  let component: NativeFollowingSearch | null = null;
  let searching = initialSearching;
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
          <NativeFollowingSearch
            ref={(instance) => {
              component = instance;
              if (instance && instance.state.searching !== searching) instance.setState({ searching });
            }}
            initialSearching={searching}
            restoreRowLimit={restoreRowLimit}
          >
            {children}
          </NativeFollowingSearch>
        ) : (
          children
        );
      },
  );
  sidebar.refresh((restore) => {
    restoreLimit = restore;
  });

  return {
    search: (next: boolean): void => {
      if (searching === next) return;
      searching = next;
      component?.setState({ searching: next });
    },
    dispose: (): void => {
      active = false;
      restore();
      restoreRowLimit();
      component?.setState({ searching: false });
      component = null;
    },
  };
}

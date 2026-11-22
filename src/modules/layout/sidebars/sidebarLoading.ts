import { findReactComponent, watchReactComponents } from '~/composables/UseReactHook';
import { readModuleSetting } from '~/db/moduleSettings';
import { findNativeFollowingQuery } from '~/modules/layout/sidebars/sidebar-following-tools/nativeFollowingQuery';

export function initializeSidebar(): () => void {
  const revealed = new WeakSet<HTMLElement>();
  return watchReactComponents<Record<string, unknown>, HTMLElement>({
    identify: (fiber) => {
      const host = fiber.stateNode;
      if (
        !(host instanceof HTMLElement) ||
        host.parentElement?.id !== 'sidebar-wrapper' ||
        !host.classList.contains('no-scrollbar')
      )
        return null;
      if (revealed.has(host)) return { key: 'ready', data: host };

      const skeleton = findReactComponent<{ className?: string }>(
        (child) =>
          typeof child.memoizedProps?.className === 'string' &&
          child.memoizedProps.className.split(' ').includes('animate-pulse'),
        fiber,
      );
      if (skeleton) return null;
      const following = findReactComponent<{ enabled?: boolean }>(
        (child) => child.memoizedProps?.enabled === true && findNativeFollowingQuery(child) !== null,
        fiber,
      );
      if (following) {
        const enhanced = [
          'sidebar-online-offline',
          'sidebar-viewer-sort',
          'sidebar-favorites',
          'sidebar-following-tools',
          'auto-expand-following',
        ].some((id) => readModuleSetting(id) === true);
        if (
          enhanced &&
          !findReactComponent<{ 'data-zenx-sidebar-view-ready'?: string }>(
            (child) => child.memoizedProps?.['data-zenx-sidebar-view-ready'] === '',
            fiber,
          )
        )
          return null;
      }
      return { key: 'ready', data: host };
    },
    hook: (_fiber, host) => {
      revealed.add(host);
      host.setAttribute('data-zenx-sidebar-ready', '');
      return (): void => {
        // Changing the layout setting must not hide an already visible sidebar.
        if (host.isConnected) return;
        revealed.delete(host);
        host.removeAttribute('data-zenx-sidebar-ready');
      };
    },
  });
}

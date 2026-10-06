import { useCallback, useEffect, useRef, useState } from 'react';
import {
  findFiberParent,
  findReactComponent,
  getReactHost,
  watchReactComponents,
  watchReactHost,
} from '~/composables/UseReactHook';
import { useFollowedChannels } from '~/composables/useFollowedChannels';
import { findNativeFollowing } from '~/modules/sidebars/nativeSidebar';
import type { NativeFollowing } from '~/modules/sidebars/nativeSidebar';
import { mountNativeFollowingSearch } from '~/modules/sidebars/sidebar-following-tools/mountNativeFollowingSearch';

interface FollowingHosts {
  search: HTMLElement | null;
  before: Node | null;
  results: HTMLElement | null;
  visible: boolean;
}

export function useSidebarFollowingSearch() {
  const inputRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef('');
  const expandedRef = useRef(false);
  const nativeRef = useRef<ReturnType<typeof mountNativeFollowingSearch> | null>(null);
  const [query, setQuery] = useState('');
  const [hosts, setHosts] = useState<FollowingHosts>({ search: null, before: null, results: null, visible: false });
  const { channels, hasError, isLoading, loadChannels } = useFollowedChannels();

  const updateQuery = useCallback(
    (value: string): void => {
      queryRef.current = value;
      setQuery(value);
      nativeRef.current?.search(expandedRef.current && Boolean(value.trim()));
      if (value.trim()) loadChannels();
    },
    [loadChannels],
  );

  useEffect(() => {
    let search: HTMLElement | null = null;
    let before: Node | null = null;
    let navigation: HTMLElement | null = null;
    let results: HTMLElement | null = null;

    const render = (): void => {
      const visible = Boolean(results && navigation && navigation.getBoundingClientRect().width >= 100);
      expandedRef.current = visible;
      nativeRef.current?.search(visible && Boolean(queryRef.current.trim()));
      const next = { search, before, results, visible };
      setHosts((current) =>
        current.search === next.search &&
        current.before === next.before &&
        current.results === next.results &&
        current.visible === next.visible
          ? current
          : next,
      );
    };
    const stopNavigation = watchReactHost(
      (props) => props['data-testid'] === 'sidebar-drops',
      (element, fiber) => {
        const item = findFiberParent(fiber, (parent) => parent.type === 'li');
        const anchor = item && getReactHost(item);
        if (!anchor?.parentElement) return (): void => undefined;
        navigation = element;
        search = anchor.parentElement;
        before = anchor.nextSibling;
        const resize = new ResizeObserver(render);
        resize.observe(element);
        render();
        return (): void => {
          resize.disconnect();
          if (navigation !== element) return;
          navigation = null;
          search = null;
          before = null;
          render();
        };
      },
    );
    const stopNative = watchReactComponents<{ enabled?: boolean }, NativeFollowing>({
      identify: (fiber) => {
        if (typeof fiber.type !== 'function' || typeof fiber.memoizedProps?.enabled !== 'boolean') return null;
        const section = findReactComponent((child) => child.type === 'section', fiber);
        const sidebar = section && findNativeFollowing(section);
        return sidebar?.owner === fiber ? { key: 'following', data: sidebar } : null;
      },
      hook: (_fiber, sidebar) => {
        const native = mountNativeFollowingSearch(sidebar, expandedRef.current && Boolean(queryRef.current.trim()));
        nativeRef.current = native;
        render();
        return (): void => {
          native.dispose();
          if (nativeRef.current === native) nativeRef.current = null;
        };
      },
    });
    const stopFollowing = watchReactComponents<object, NativeFollowing>({
      identify: (fiber) => {
        if (fiber.type !== 'section') return null;
        const sidebar = findNativeFollowing(fiber);
        return sidebar ? { key: 'following', data: sidebar } : null;
      },
      hook: (_fiber, sidebar) => {
        results = sidebar.host;
        render();
        return (): void => {
          if (results !== sidebar.host) return;
          results = null;
          render();
        };
      },
    });

    const keydown = (event: KeyboardEvent): void => {
      if (
        event.repeat ||
        !event.ctrlKey ||
        !event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.key.toLowerCase() !== 'f'
      )
        return;
      if (!inputRef.current) return;
      event.preventDefault();
      inputRef.current.focus();
      inputRef.current.select();
    };
    document.addEventListener('keydown', keydown);
    return (): void => {
      stopFollowing();
      stopNative();
      stopNavigation();
      document.removeEventListener('keydown', keydown);
    };
  }, []);

  return { inputRef, query, hosts, channels, hasError, isLoading, updateQuery };
}

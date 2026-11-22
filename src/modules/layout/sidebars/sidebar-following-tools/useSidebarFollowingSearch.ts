import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { findFiberParent, getReactHost, watchReactHost } from '~/composables/UseReactHook';
import { setSidebarSearchActive } from '~/modules/layout/sidebars/sidebarState';
import { useNativeSidebar } from '~/modules/layout/sidebars/useNativeSidebar';

interface SearchHost {
  target: HTMLElement;
  before: Node | null;
}

export function useSidebarFollowingSearch() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [searchHost, setSearchHost] = useState<SearchHost | null>(null);
  const { followingHost, channels, complete, error, expanded, load } = useNativeSidebar();
  const visible = Boolean(searchHost && followingHost && expanded);
  const searching = visible && Boolean(query.trim());

  useEffect(
    () =>
      watchReactHost(
        (props) => props['data-testid'] === 'sidebar-drops',
        (_element, fiber) => {
          const item = findFiberParent(fiber, (parent) => parent.type === 'li');
          const anchor = item && getReactHost(item);
          const target = anchor?.parentElement;
          if (!target) return (): void => undefined;

          const host = { target, before: anchor.nextSibling };
          setSearchHost(host);
          return (): void => setSearchHost((current) => (current === host ? null : current));
        },
      ),
    [],
  );

  useLayoutEffect(() => {
    setSidebarSearchActive(searching);
    return (): void => setSidebarSearchActive(false);
  }, [searching]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.repeat ||
        !event.ctrlKey ||
        !event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.key.toLowerCase() !== 'f' ||
        !inputRef.current
      )
        return;

      event.preventDefault();
      inputRef.current.focus();
      inputRef.current.select();
    };

    document.addEventListener('keydown', onKeyDown);
    return (): void => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const updateQuery = (value: string): void => {
    setQuery(value);
    if (value.trim()) load();
  };

  return {
    inputRef,
    query,
    channels,
    hasError: error,
    isLoading: !complete && !error,
    hosts: {
      search: searchHost?.target ?? null,
      before: searchHost?.before ?? null,
      results: followingHost,
      visible,
    },
    updateQuery,
  };
}

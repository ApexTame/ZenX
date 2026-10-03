import { useEffect, useRef, useState } from 'react';
import { watchReactHost, findFiberParent, getReactHost, visitReactFibers } from '~/composables/UseReactHook';

interface FollowingHosts {
  search: HTMLElement | null;
  before: Node | null;
  results: HTMLElement | null;
  visible: boolean;
}

export function useSidebarFollowingSearch() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const setQueryRef = useRef<((query: string) => void) | null>(null);
  const [hosts, setHosts] = useState<FollowingHosts>({ search: null, before: null, results: null, visible: false });

  useEffect(() => {
    let searchHost: HTMLElement | null = null;
    let searchBefore: Node | null = null;
    let link: HTMLElement | null = null;
    let section: HTMLElement | null = null;
    let controls: Element | null = null;
    let sectionOwner: symbol | null = null;
    let navigationOwner: symbol | null = null;
    const rows = new Set<HTMLElement>();
    const queryRef = { current: '' };

    const visible = (): boolean => Boolean(section && link && link.getBoundingClientRect().width >= 100);
    const updateVisibility = (): void => {
      const searching = visible() && Boolean(queryRef.current.trim());
      rows.forEach((row) => row.classList.toggle('zenx-sidebar-following-search-hidden', searching));
      controls?.classList.toggle('zenx-sidebar-following-controls-hidden', searching);
    };
    const render = (): void => {
      updateVisibility();
      setHosts({ search: searchHost, before: searchBefore, results: section, visible: visible() });
    };
    setQueryRef.current = (nextQuery: string): void => {
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      updateVisibility();
    };
    const stopSection = watchReactHost(
      (_props, fiber) => {
        if (fiber.type !== 'section') return false;
        let following = false;
        visitReactFibers(fiber, (child) => {
          if ((child.memoizedProps as { sectionName?: string } | null)?.sectionName === 'following') following = true;
        });
        return following;
      },
      (element) => {
        const owner = Symbol();
        sectionOwner = owner;
        section = element;
        const sectionControls = element.nextElementSibling;
        controls = sectionControls;
        render();
        return (): void => {
          sectionControls?.classList.remove('zenx-sidebar-following-controls-hidden');
          if (sectionOwner !== owner) return;
          sectionOwner = null;
          controls = null;
          section = null;
          render();
        };
      },
    );
    const stopRows = watchReactHost(
      (props) =>
        typeof props['data-testid'] === 'string' && props['data-testid'].startsWith('sidebar-following-channel-'),
      (_element, fiber) => {
        const row = findFiberParent(fiber, (parent) => parent.type === 'button')?.stateNode;
        if (!(row instanceof HTMLElement)) return (): void => undefined;
        rows.add(row);
        updateVisibility();
        return (): void => {
          rows.delete(row);
          row.classList.remove('zenx-sidebar-following-search-hidden');
        };
      },
    );
    const stopNavigation = watchReactHost(
      (props) => props['data-testid'] === 'sidebar-drops',
      (element, fiber) => {
        const item = findFiberParent(fiber, (parent) => parent.type === 'li');
        const anchor = item && getReactHost(item);
        if (!anchor?.parentElement) return (): void => undefined;
        const owner = Symbol();
        navigationOwner = owner;
        link = element;
        searchHost = anchor.parentElement;
        searchBefore = anchor.nextSibling;
        const resize = new ResizeObserver(render);
        resize.observe(element);
        render();
        return (): void => {
          resize.disconnect();
          if (navigationOwner !== owner) return;
          navigationOwner = null;
          searchHost = null;
          searchBefore = null;
          link = null;
          render();
        };
      },
    );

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
      stopNavigation();
      stopRows();
      stopSection();
      setQueryRef.current = null;
      document.removeEventListener('keydown', keydown);
    };
  }, []);

  return { inputRef, query, hosts, updateQuery: (value: string): void => setQueryRef.current?.(value) };
}

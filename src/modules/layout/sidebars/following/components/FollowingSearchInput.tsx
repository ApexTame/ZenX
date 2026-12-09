import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { findFiberParent, getReactHost, watchReactHost } from '~/composables/UseReactHook';
import { ComponentPortal } from '~/modules/mountComponent';
import { setSidebarSearchQuery, useNativeSidebar } from '~/modules/layout/sidebars/core/sidebarStore';

interface SearchHost {
  target: HTMLElement;
  before: Node | null;
}

export function FollowingSearchInput(): React.JSX.Element | null {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [host, setHost] = useState<SearchHost | null>(null);
  const { following, expanded, load } = useNativeSidebar();
  const visible = Boolean(host && following && expanded);
  const activeQuery = visible ? query.trim() : '';

  useEffect(
    () =>
      watchReactHost(
        (props) => props['data-testid'] === 'sidebar-drops',
        (_element, fiber) => {
          const listItem = findFiberParent(fiber, (parent) => parent.type === 'li');
          const anchor = listItem && getReactHost(listItem);
          const target = anchor?.parentElement;
          if (!target) return (): void => undefined;

          const nextHost = { target, before: anchor.nextSibling };
          setHost(nextHost);
          return (): void => setHost((current) => (current === nextHost ? null : current));
        },
        { testId: 'sidebar-drops' },
      ),
    [],
  );

  useLayoutEffect(() => {
    setSidebarSearchQuery(activeQuery);
    return (): void => setSidebarSearchQuery('');
  }, [activeQuery]);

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
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current.focus();
      inputRef.current.select();
    };

    document.addEventListener('keydown', onKeyDown);
    return (): void => document.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!host || !visible) return null;

  const updateQuery = (value: string): void => {
    setQuery(value);
    if (value.trim()) load();
  };

  return (
    <ComponentPortal target={host.target} before={host.before}>
      <li className="zenx-sidebar-search">
        <SearchIcon />
        <input
          ref={inputRef}
          value={query}
          aria-label="Search followed channels"
          placeholder="Search"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            updateQuery('');
            event.currentTarget.blur();
          }}
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear followed channel search"
            title="Clear search"
            onClick={() => updateQuery('')}
          >
            <CloseIcon />
          </button>
        ) : null}
      </li>
    </ComponentPortal>
  );
}

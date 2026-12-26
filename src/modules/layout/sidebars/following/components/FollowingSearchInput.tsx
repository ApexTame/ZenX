import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { findFiberParent, getReactHost, watchReactHost } from '~/composables/UseReactHook';
import { ComponentPortal } from '~/modules/mountComponent';
import { findNativeFollowing } from '~/modules/layout/sidebars/core/kickSidebar';
import { setSidebarSearchQuery, useNativeSidebar } from '~/modules/layout/sidebars/core/sidebarStore';

interface SearchHost {
  target: HTMLElement;
  anchor: HTMLElement | null;
  listItem: boolean;
}

function resolveBeforeNode(host: SearchHost): Node | null {
  if (host.listItem) {
    return host.anchor?.parentElement === host.target ? host.anchor.nextSibling : null;
  }
  for (let child = host.target.firstElementChild; child; child = child.nextElementSibling) {
    if (
      (child.tagName === 'SPAN' && (child as HTMLElement).hidden) ||
      child.classList.contains('zenx-sidebar-favorites') ||
      child.classList.contains('zenx-sidebar-search')
    ) {
      continue;
    }
    let next = child.nextSibling;
    while (next instanceof HTMLElement && next.classList.contains('zenx-sidebar-search')) {
      next = next.nextSibling;
    }
    return next;
  }
  return null;
}

export function FollowingSearchInput(): React.JSX.Element | null {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [host, setHost] = useState<SearchHost | null>(null);
  const { following, expanded, load } = useNativeSidebar();
  const visible = Boolean(host && following && expanded);
  const activeQuery = visible ? query.trim() : '';

  useEffect(() => {
    let legacyHost: SearchHost | null = null;
    let nextHost: SearchHost | null = null;

    const sync = (): void => {
      if (legacyHost && legacyHost.target.isConnected && getComputedStyle(legacyHost.target).display !== 'none') {
        setHost(legacyHost);
        return;
      }
      if (nextHost && nextHost.target.isConnected) {
        setHost(nextHost);
        return;
      }
      setHost(null);
    };

    const stopDrops = watchReactHost(
      (props) => props['data-testid'] === 'sidebar-drops',
      (_element, fiber) => {
        const listItem = findFiberParent(fiber, (parent) => parent.type === 'li');
        const anchor = listItem && getReactHost(listItem);
        const target = anchor?.parentElement;
        if (!target) return (): void => undefined;

        const candidate: SearchHost = { target, anchor, listItem: true };
        legacyHost = candidate;
        sync();
        return (): void => {
          if (legacyHost === candidate) legacyHost = null;
          sync();
        };
      },
      { testId: 'sidebar-drops' },
    );

    const stopFollowingSection = watchReactHost(
      (_props, fiber) => {
        if (fiber.type !== 'section' || !(fiber.stateNode instanceof HTMLElement)) return false;
        const section = fiber.stateNode;
        if (!section.closest('#sidebar-wrapper')) return false;
        return (
          Boolean(section.querySelector(':scope > [data-zenx-sidebar-view-ready]')) ||
          section.previousElementSibling?.hasAttribute('data-zenx-sidebar-view-ready') === true ||
          Boolean(findNativeFollowing(fiber))
        );
      },
      (section) => {
        const candidate: SearchHost = { target: section, anchor: null, listItem: false };
        nextHost = candidate;
        sync();
        return (): void => {
          if (nextHost === candidate) nextHost = null;
          sync();
        };
      },
      { tag: 'section' },
    );

    return (): void => {
      stopDrops();
      stopFollowingSection();
    };
  }, []);

  useLayoutEffect(() => setSidebarSearchQuery(activeQuery), [activeQuery]);
  useLayoutEffect(() => () => setSidebarSearchQuery(''), []);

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

  const content = (
    <>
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
    </>
  );

  return (
    <ComponentPortal target={host.target} before={resolveBeforeNode(host)}>
      {host.listItem ? (
        <li className="zenx-sidebar-search">{content}</li>
      ) : (
        <div className="zenx-sidebar-search" data-sidebar-surface="next">
          {content}
        </div>
      )}
    </ComponentPortal>
  );
}

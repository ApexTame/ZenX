import { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { SidebarFollowingFeature } from '~/modules/sidebar-following-tools/SidebarFollowingFeature';

interface SearchNavigation {
  item: HTMLLIElement;
  link: HTMLAnchorElement;
}

function findSearchNavigation(): SearchNavigation | null {
  const link = document.querySelector<HTMLAnchorElement>('a[data-testid="sidebar-drops"]');
  const item = link?.closest('li');
  if (!link || !(item instanceof HTMLLIElement) || !(item.parentElement instanceof HTMLUListElement)) return null;

  return { item, link };
}

function findFollowingSection(): HTMLElement | null {
  const sidebar = document.getElementById('sidebar-wrapper');
  if (!sidebar) return null;

  return (
    [...sidebar.querySelectorAll<HTMLElement>('section')].find(
      (candidate) => candidate.firstElementChild?.textContent?.trim() === 'Following',
    ) ?? null
  );
}

function findChannelElement(anchor: HTMLAnchorElement, section: HTMLElement): HTMLElement | null {
  let element: HTMLElement = anchor;
  while (element.parentElement && element.parentElement !== section) element = element.parentElement;
  return element.parentElement === section ? element : null;
}

function getNativeFollowingRows(section: HTMLElement, resultsHost: HTMLElement): HTMLElement[] {
  const elements = new Set(
    [...section.querySelectorAll<HTMLAnchorElement>('a[href]')]
      .filter((anchor) => !resultsHost.contains(anchor))
      .map((anchor) => findChannelElement(anchor, section))
      .filter((element): element is HTMLElement => Boolean(element)),
  );
  return [...elements];
}

export function mountSidebarFollowingSearch(): () => void {
  const host = document.createElement('li');
  host.className = 'zenx-sidebar-following-search-root';
  const resultsHost = document.createElement('div');
  resultsHost.className = 'zenx-sidebar-following-results-root';
  const root = createRoot(host);
  const inputRef = createRef<HTMLInputElement>();
  let navigation: SearchNavigation | null = null;
  let section: HTMLElement | null = null;
  let controls: Element | null = null;
  let rows: HTMLElement[] = [];
  let query = '';
  let animationFrame = 0;
  let renderedVisible: boolean | null = null;
  let renderedResultsHost: HTMLElement | null = null;

  const clearRows = (): void => {
    rows.forEach((element) => element.classList.remove('zenx-sidebar-following-search-hidden'));
    rows = [];
  };

  const isSearchVisible = (): boolean =>
    Boolean(navigation && section && navigation.link.getBoundingClientRect().width >= 100);

  const updateNativeVisibility = (): void => {
    const hasActiveQuery = isSearchVisible() && Boolean(query.trim());
    rows.forEach((element) => element.classList.toggle('zenx-sidebar-following-search-hidden', hasActiveQuery));
    controls?.classList.toggle('zenx-sidebar-following-controls-hidden', hasActiveQuery);
  };

  const render = (): void => {
    const isVisible = isSearchVisible();
    const nextResultsHost = section ? resultsHost : null;
    if (renderedVisible === isVisible && renderedResultsHost === nextResultsHost) return;

    renderedVisible = isVisible;
    renderedResultsHost = nextResultsHost;
    root.render(
      <SidebarFollowingFeature
        inputRef={inputRef}
        isVisible={isVisible}
        resultsHost={nextResultsHost}
        onQueryChange={(nextQuery: string) => {
          query = nextQuery;
          updateNativeVisibility();
        }}
      />,
    );
  };

  const synchronize = (): void => {
    animationFrame = 0;
    const nextNavigation = findSearchNavigation();
    if (!nextNavigation) {
      clearRows();
      navigation = null;
      section = null;
      controls?.classList.remove('zenx-sidebar-following-controls-hidden');
      controls = null;
      host.remove();
      resultsHost.remove();
      renderedVisible = null;
      renderedResultsHost = null;
      root.render(null);
      return;
    }

    if (navigation?.item !== nextNavigation.item || host.previousElementSibling !== nextNavigation.item) {
      nextNavigation.item.insertAdjacentElement('afterend', host);
    }
    navigation = nextNavigation;

    const nextSection = findFollowingSection();
    if (section !== nextSection) {
      clearRows();
      controls?.classList.remove('zenx-sidebar-following-controls-hidden');
      resultsHost.remove();
      section = nextSection;
    }

    clearRows();
    if (section) {
      if (resultsHost.parentElement !== section) {
        section.firstElementChild?.insertAdjacentElement('afterend', resultsHost);
      }
      rows = getNativeFollowingRows(section, resultsHost);
    }
    const nextControls = section?.nextElementSibling ?? null;
    if (controls !== nextControls) controls?.classList.remove('zenx-sidebar-following-controls-hidden');
    controls = nextControls;
    updateNativeVisibility();
    render();
  };

  const schedule = (): void => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(synchronize);
  };

  const containsSidebar = (node: Node): boolean => {
    if (!(node instanceof Element)) return false;
    return (
      node.matches('#sidebar-wrapper, a[data-testid="sidebar-drops"]') ||
      Boolean(node.querySelector('#sidebar-wrapper, a[data-testid="sidebar-drops"]'))
    );
  };

  const affectsSidebar = (mutation: MutationRecord): boolean => {
    if (host.contains(mutation.target) || resultsHost.contains(mutation.target)) return false;

    const target = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
    if (target?.closest('#sidebar-wrapper')) return true;

    return [...mutation.addedNodes, ...mutation.removedNodes].some(containsSidebar);
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.repeat ||
      !event.ctrlKey ||
      !event.shiftKey ||
      event.altKey ||
      event.metaKey ||
      event.key.toLocaleLowerCase() !== 'f'
    )
      return;

    const input = inputRef.current;
    if (!input) return;

    event.preventDefault();
    input.focus();
    input.select();
  };

  const observer = new MutationObserver((mutations) => {
    if (mutations.some(affectsSidebar)) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('keydown', handleKeyDown);
  window.addEventListener('resize', schedule);
  synchronize();

  return (): void => {
    observer.disconnect();
    document.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('resize', schedule);
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    clearRows();
    controls?.classList.remove('zenx-sidebar-following-controls-hidden');
    root.unmount();
    host.remove();
    resultsHost.remove();
  };
}

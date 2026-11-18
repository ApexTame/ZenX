import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import type { SettingsEditorModule, SettingsSearchResult, SettingsSelection } from '~/app/settings/settings';
import {
  createSettingsCategories,
  findSettingsLocation,
  getDefaultSelection,
  getModuleAnchorId,
  getSettingsSearchResults,
  getSubcategoryAnchorId,
} from '~/app/settings/settings';

type SettingsPanel = { kind: 'category' } | { kind: 'profile' } | { kind: 'editor'; module: SettingsEditorModule };
const SidebarCollapsedStorageKey = 'zenx-settings-sidebar-collapsed';

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SidebarCollapsedStorageKey) === 'true';
  } catch {
    return false;
  }
}

export function useSettingsNavigation(modules: Record<string, ModuleDefinition>, open: boolean) {
  const categories = useMemo(() => createSettingsCategories(modules), [modules]);
  const [selection, setSelection] = useState<SettingsSelection>(() => getDefaultSelection(categories));
  const [panel, setPanel] = useState<SettingsPanel>({ kind: 'category' });
  const [searchQuery, setSearchText] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollingTo = useRef<SettingsSelection | null>(null);
  const scrollFrame = useRef(0);
  const scrollTimer = useRef(0);
  const location = findSettingsLocation(categories, selection);
  const searchResults = useMemo(() => getSettingsSearchResults(categories, searchQuery), [categories, searchQuery]);

  const cancelScroll = useCallback((): void => {
    window.cancelAnimationFrame(scrollFrame.current);
    window.clearTimeout(scrollTimer.current);
    scrollingTo.current = null;
  }, []);

  const scrollTo = (next: SettingsSelection, anchorId: string | null, center = false): void => {
    cancelScroll();
    scrollingTo.current = next.subcategoryId ? next : null;
    scrollFrame.current = window.requestAnimationFrame(() => {
      scrollFrame.current = 0;
      const scroller = contentRef.current;
      const target = anchorId ? scroller?.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`) : null;
      if (!scroller || (anchorId && !target)) {
        scrollingTo.current = null;
        return;
      }
      const offset = target
        ? target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
        : 0;
      const top = target ? offset - (center ? (scroller.clientHeight - target.offsetHeight) / 2 : 16) : 0;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scroller.scrollTo({ top, behavior: reducedMotion ? 'instant' : 'smooth' });
      if (center) target?.focus({ preventScroll: true });
      scrollTimer.current = window.setTimeout(() => {
        scrollingTo.current = null;
        scrollTimer.current = 0;
      }, 500);
    });
  };

  const navigateTo = (next: SettingsSelection, anchorId: string | null, focusModule = false): void => {
    setPanel({ kind: 'category' });
    setSearchText('');
    setSelection(next);
    scrollTo(next, anchorId, focusModule);
  };

  const selectSubcategory = (categoryId: number, subcategoryId: string): void => {
    navigateTo({ categoryId, subcategoryId }, getSubcategoryAnchorId(categoryId, subcategoryId));
  };

  const selectCategory = (categoryId: number): void => {
    const category = categories.find((item) => item.id === categoryId);
    if (category) navigateTo({ categoryId, subcategoryId: category.subcategories[0]?.id ?? null }, null);
  };

  const selectSearchResult = (result: SettingsSearchResult): void => {
    const { categoryId, subcategoryId, module } = result;
    navigateTo({ categoryId, subcategoryId }, getModuleAnchorId(module.id), true);
  };

  const selectProfile = (): void => {
    setPanel({ kind: 'profile' });
    setSearchText('');
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  };

  const setSearchQuery = (query: string): void => {
    cancelScroll();
    setSearchText(query);
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  };

  const setVisibleSubcategory = useCallback((categoryId: number, subcategoryId: string): void => {
    const target = scrollingTo.current;
    if (target && (target.categoryId !== categoryId || target.subcategoryId !== subcategoryId)) return;
    if (target) scrollingTo.current = null;
    setSelection((current) =>
      current.categoryId !== categoryId || current.subcategoryId === subcategoryId
        ? current
        : { categoryId, subcategoryId },
    );
  }, []);

  const toggleSidebar = useCallback((): void => {
    setSidebarCollapsed((current) => !current);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(SidebarCollapsedStorageKey, String(sidebarCollapsed));
    } catch {
      // Keep the current page state when storage is unavailable.
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (
        event.repeat ||
        !event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'b' ||
        window.matchMedia('(max-width: 680px)').matches
      )
        return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener('keydown', handleKeyDown);
    return (): void => window.removeEventListener('keydown', handleKeyDown);
  }, [open, toggleSidebar]);

  useEffect(() => (open ? cancelScroll : undefined), [open, cancelScroll]);

  const openEditor = (module: SettingsEditorModule): void => {
    setPanel({ kind: 'editor', module });
    cancelScroll();
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  };

  const closeEditor = (): void => {
    if (panel.kind !== 'editor') return;
    setPanel({ kind: 'category' });
    scrollTo(selection, getModuleAnchorId(panel.module.id), true);
  };

  return {
    categories,
    panel,
    searchQuery,
    searchResults,
    sidebarCollapsed,
    contentRef,
    activeCategory: location.category,
    activeSubcategory: location.subcategory,
    selectCategory,
    selectSubcategory,
    selectProfile,
    selectSearchResult,
    setSearchQuery,
    setVisibleSubcategory,
    toggleSidebar,
    openEditor,
    closeEditor,
  };
}

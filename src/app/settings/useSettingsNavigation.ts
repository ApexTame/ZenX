import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import type { SettingsModule, SettingsSearchResult, SettingsSelection } from '~/app/settings/settings';
import {
  createSettingsCategories,
  findSettingsLocation,
  getDefaultSelection,
  getModuleAnchorId,
  getSettingsSearchResults,
  getSubcategoryAnchorId,
} from '~/app/settings/settings';

export type SettingsPanel = { kind: 'category' } | { kind: 'profile' } | { kind: 'editor'; module: SettingsModule };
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
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollingTo = useRef<SettingsSelection | null>(null);
  const scrollFrame = useRef(0);
  const scrollTimer = useRef(0);
  const location = findSettingsLocation(categories, selection);
  const searchResults = useMemo(() => getSettingsSearchResults(categories, searchQuery), [categories, searchQuery]);

  const scrollTo = (next: SettingsSelection, anchorId: string | null, center = false): void => {
    window.cancelAnimationFrame(scrollFrame.current);
    window.clearTimeout(scrollTimer.current);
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
      const top = target ? offset - (center ? (scroller.clientHeight - target.offsetHeight) / 2 : 34) : 0;
      scroller.scrollTo({ top, behavior: 'smooth' });
      scrollTimer.current = window.setTimeout(() => {
        scrollingTo.current = null;
        scrollTimer.current = 0;
      }, 500);
    });
  };

  const selectSubcategory = (categoryId: number, subcategoryId: string | null): void => {
    const next = { categoryId, subcategoryId };
    setPanel({ kind: 'category' });
    setSearchQuery('');
    setSelection(next);
    scrollTo(next, subcategoryId ? getSubcategoryAnchorId(categoryId, subcategoryId) : null);
  };

  const selectCategory = (categoryId: number): void => {
    const category = categories.find((item) => item.id === categoryId);
    if (category) selectSubcategory(category.id, category.subcategories[0]?.id ?? null);
  };

  const selectSearchResult = (result: SettingsSearchResult): void => {
    const next = { categoryId: result.categoryId, subcategoryId: result.subcategoryId };
    setPanel({ kind: 'category' });
    setSearchQuery('');
    setSelection(next);
    scrollTo(next, getModuleAnchorId(result.module.id), true);
  };

  const selectProfile = (): void => {
    setPanel({ kind: 'profile' });
    setSearchQuery('');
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
    setSearchQuery('');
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
      if (event.repeat || !event.ctrlKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'b') return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener('keydown', handleKeyDown);
    return (): void => window.removeEventListener('keydown', handleKeyDown);
  }, [open, toggleSidebar]);

  useEffect(
    () => () => {
      window.cancelAnimationFrame(scrollFrame.current);
      window.clearTimeout(scrollTimer.current);
    },
    [],
  );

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
    openEditor: (module: SettingsModule): void => {
      setPanel({ kind: 'editor', module });
      window.cancelAnimationFrame(scrollFrame.current);
      window.clearTimeout(scrollTimer.current);
      scrollingTo.current = null;
      contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    },
    closeEditor: (): void => setPanel({ kind: 'category' }),
  };
}

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readModuleSetting } from '~/db/moduleSettings';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import type {
  SettingsEditorModule,
  SettingsIndex,
  SettingsSearchResult,
  SettingsSelection,
} from '~/app/settings/settings';
import {
  Categories,
  createSettingsIndex,
  getModuleAnchorId,
  getSubcategoryAnchorId,
  isSettingsGroupEnabled,
  resolveSettingsLocation,
  searchSettings,
} from '~/app/settings/settings';
import { createSettingsScrollController, measureScrollDestination } from '~/app/settings/settingsScroll';

type SettingsPanel = { kind: 'category' } | { kind: 'profile' } | { kind: 'editor'; module: SettingsEditorModule };

const SidebarCollapsedStorageKey = 'zenx-settings-sidebar-collapsed';

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SidebarCollapsedStorageKey) === 'true';
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SidebarCollapsedStorageKey, String(collapsed));
  } catch {
    // Keep the current page state when storage is unavailable.
  }
}

function getVisibleModuleAnchorId(
  moduleId: string,
  parentIdsByModule: SettingsIndex['parentIdsByModule'],
  definitions: Record<string, ModuleDefinition>,
): string {
  const parentIds = parentIdsByModule.get(moduleId);
  if (parentIds) {
    for (const parentId of parentIds) {
      const parent = definitions[parentId];
      if (parent && !isSettingsGroupEnabled(parent, readModuleSetting(parentId))) return getModuleAnchorId(parentId);
    }
  }
  return getModuleAnchorId(moduleId);
}

export function useSettingsNavigation(modules: Record<string, ModuleDefinition>, open: boolean) {
  const index = useMemo(() => createSettingsIndex(modules), [modules]);
  const [selection, setSelection] = useState<SettingsSelection>({ categoryId: Categories.Home, subcategoryId: null });
  const [panel, setPanel] = useState<SettingsPanel>({ kind: 'category' });
  const [searchQuery, setSearchText] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollingTo = useRef<SettingsSelection | null>(null);
  const [scrollController] = useState(createSettingsScrollController);

  const location = resolveSettingsLocation(index, selection);
  const searchResults = useMemo(() => searchSettings(index, searchQuery), [index, searchQuery]);

  const restoreCategory = useEffectEvent(() => {
    const scroller = contentRef.current;
    const { category, subcategory } = location;
    if (!scroller || panel.kind !== 'category' || searchQuery.trim() || !subcategory) return;
    if (subcategory === category.subcategories[0]) return;
    const anchorId = getSubcategoryAnchorId(category.id, subcategory.id);
    const target = scroller.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`);
    if (target) scroller.scrollTop = measureScrollDestination(scroller, target, false);
  });

  useLayoutEffect(() => {
    if (open) restoreCategory();
  }, [open]);

  const cancelScroll = useCallback((): void => {
    scrollController.cancel();
    scrollingTo.current = null;
  }, [scrollController]);

  const scrollTo = useCallback(
    (next: SettingsSelection, anchorId: string | null, center = false, sameCategoryMounted = false): void => {
      scrollingTo.current = next.subcategoryId ? next : null;
      scrollController.scrollTo(() => contentRef.current, anchorId, {
        center,
        immediate: sameCategoryMounted,
        onFinish: () => {
          scrollingTo.current = null;
        },
      });
    },
    [scrollController],
  );

  const selectCategory = useCallback(
    (categoryId: number): void => {
      const category = index.categoryById.get(categoryId);
      if (!category) return;
      const next: SettingsSelection = { categoryId, subcategoryId: category.subcategories[0]?.id ?? null };
      const stayingOnCategory = panel.kind === 'category' && !searchQuery.trim() && categoryId === location.category.id;

      setPanel((current) => (current.kind === 'category' ? current : { kind: 'category' }));
      setSearchText((current) => (current ? '' : current));
      setSelection((current) =>
        current.categoryId === next.categoryId && current.subcategoryId === next.subcategoryId ? current : next,
      );

      if (stayingOnCategory) {
        scrollTo(next, null, false, true);
        return;
      }
      cancelScroll();
      if (contentRef.current) contentRef.current.scrollTop = 0;
    },
    [cancelScroll, index, location.category.id, panel.kind, scrollTo, searchQuery],
  );

  const selectSubcategory = useCallback(
    (categoryId: number, subcategoryId: string): void => {
      const next: SettingsSelection = { categoryId, subcategoryId };
      const sameCategoryMounted =
        panel.kind === 'category' && !searchQuery.trim() && categoryId === location.category.id;
      setPanel((current) => (current.kind === 'category' ? current : { kind: 'category' }));
      setSearchText((current) => (current ? '' : current));
      setSelection((current) =>
        current.categoryId === next.categoryId && current.subcategoryId === next.subcategoryId ? current : next,
      );
      scrollTo(next, getSubcategoryAnchorId(categoryId, subcategoryId), false, sameCategoryMounted);
    },
    [location.category.id, panel.kind, scrollTo, searchQuery],
  );

  const selectSearchResult = useCallback(
    (result: SettingsSearchResult): void => {
      const next: SettingsSelection = { categoryId: result.categoryId, subcategoryId: result.subcategoryId };
      setPanel((current) => (current.kind === 'category' ? current : { kind: 'category' }));
      setSearchText((current) => (current ? '' : current));
      setSelection(next);
      scrollTo(next, getVisibleModuleAnchorId(result.module.id, index.parentIdsByModule, modules), true, false);
    },
    [index.parentIdsByModule, modules, scrollTo],
  );

  const selectProfile = useCallback((): void => {
    cancelScroll();
    setPanel((current) => (current.kind === 'profile' ? current : { kind: 'profile' }));
    setSearchText((current) => (current ? '' : current));
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [cancelScroll]);

  const setSearchQuery = useCallback(
    (query: string): void => {
      cancelScroll();
      setSearchText(query);
      if (contentRef.current) contentRef.current.scrollTop = 0;
    },
    [cancelScroll],
  );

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
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    writeSidebarCollapsed(next);
  }, [sidebarCollapsed]);

  const openEditor = useCallback(
    (module: SettingsEditorModule): void => {
      cancelScroll();
      setPanel({ kind: 'editor', module });
      if (contentRef.current) contentRef.current.scrollTop = 0;
    },
    [cancelScroll],
  );

  const closeEditor = useCallback((): void => {
    if (panel.kind !== 'editor') return;
    setPanel({ kind: 'category' });
    scrollTo(selection, getVisibleModuleAnchorId(panel.module.id, index.parentIdsByModule, modules), true, false);
  }, [index.parentIdsByModule, modules, panel, scrollTo, selection]);

  const handleShortcut = useEffectEvent((event: KeyboardEvent): void => {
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
  });

  useEffect(() => {
    if (!open) return;
    window.addEventListener('keydown', handleShortcut);
    return (): void => window.removeEventListener('keydown', handleShortcut);
  }, [open]);

  useEffect(() => (open ? cancelScroll : undefined), [open, cancelScroll]);

  return {
    categories: index.categories,
    categoryById: index.categoryById,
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

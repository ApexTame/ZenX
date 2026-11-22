import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readModuleSetting } from '~/db/moduleSettings';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import type { SettingsEditorModule, SettingsSearchResult, SettingsSelection } from '~/app/settings/settings';
import {
  createSettingsIndex,
  getDefaultSelection,
  getModuleAnchorId,
  getSubcategoryAnchorId,
  resolveSettingsLocation,
  searchSettings,
} from '~/app/settings/settings';

type SettingsPanel = { kind: 'category' } | { kind: 'profile' } | { kind: 'editor'; module: SettingsEditorModule };

const SidebarCollapsedStorageKey = 'zenx-settings-sidebar-collapsed';
const ScrollMinDurationMs = 280;
const ScrollMaxDurationMs = 420;

function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

function getScrollDuration(distance: number): number {
  return Math.min(ScrollMaxDurationMs, Math.max(ScrollMinDurationMs, 240 + Math.abs(distance) * 0.055));
}

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SidebarCollapsedStorageKey) === 'true';
  } catch {
    return false;
  }
}

function getVisibleModuleAnchorId(
  moduleId: string,
  parentIds: string[] | undefined,
  definitions: Record<string, ModuleDefinition>,
): string {
  if (parentIds?.length) {
    for (const parentId of parentIds) {
      const stored = readModuleSetting(parentId);
      const enabled = typeof stored === 'boolean' ? stored : Boolean(definitions[parentId]?.defaultValue);
      if (!enabled) return getModuleAnchorId(parentId);
    }
  }
  return getModuleAnchorId(moduleId);
}

export function useSettingsNavigation(modules: Record<string, ModuleDefinition>, open: boolean) {
  const index = useMemo(() => createSettingsIndex(modules), [modules]);
  const [selection, setSelection] = useState<SettingsSelection>(() => getDefaultSelection(index));
  const [panel, setPanel] = useState<SettingsPanel>({ kind: 'category' });
  const [searchQuery, setSearchText] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollingTo = useRef<SettingsSelection | null>(null);
  const scrollFrame = useRef(0);
  const scrollAbort = useRef<(() => void) | null>(null);

  const location = resolveSettingsLocation(index, selection);
  const searchResults = useMemo(() => searchSettings(index, searchQuery), [index, searchQuery]);

  const cancelScroll = useCallback((): void => {
    window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = 0;
    scrollAbort.current?.();
    scrollAbort.current = null;
    scrollingTo.current = null;
  }, []);

  const scrollTo = useCallback(
    (next: SettingsSelection, anchorId: string | null, center = false, sameCategoryMounted = false): void => {
      cancelScroll();
      scrollingTo.current = next.subcategoryId ? next : null;

      const runScroll = (): void => {
        scrollFrame.current = 0;
        const scroller = contentRef.current;
        const target = anchorId ? scroller?.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`) : null;
        if (!scroller || (anchorId && !target)) {
          scrollingTo.current = null;
          return;
        }

        const getDestination = (): number => {
          const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          if (!target) return 0;
          // Fall back to the containing section when a module sits inside a skipped content-visibility subtree.
          const measuredTarget =
            center && target.offsetHeight === 0
              ? (target.closest<HTMLElement>('.zenx-settings-subcategories > div') ?? target)
              : target;
          const offset =
            measuredTarget.offsetParent === scroller.offsetParent
              ? measuredTarget.offsetTop - scroller.offsetTop
              : measuredTarget.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
          const rawTop = offset - (center ? (scroller.clientHeight - measuredTarget.offsetHeight) / 2 : 16);
          return Math.min(maxScroll, Math.max(0, rawTop));
        };

        const destination = getDestination();
        const startTop = scroller.scrollTop;
        const distance = destination - startTop;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (center) target?.focus({ preventScroll: true });

        if (reducedMotion || Math.abs(distance) <= 1) {
          scroller.scrollTop = destination;
          scrollingTo.current = null;
          return;
        }

        const duration = getScrollDuration(distance);
        const startedAt = performance.now();
        const abortOnUserInput = (): void => cancelScroll();
        scroller.addEventListener('wheel', abortOnUserInput, { passive: true, once: true });
        scroller.addEventListener('pointerdown', abortOnUserInput, { passive: true, once: true });
        scroller.addEventListener('touchstart', abortOnUserInput, { passive: true, once: true });
        scrollAbort.current = (): void => {
          scroller.removeEventListener('wheel', abortOnUserInput);
          scroller.removeEventListener('pointerdown', abortOnUserInput);
          scroller.removeEventListener('touchstart', abortOnUserInput);
        };

        const step = (now: number): void => {
          const progress = Math.min(1, (now - startedAt) / duration);
          scroller.scrollTop = startTop + distance * easeOutCubic(progress);
          if (progress < 1) {
            scrollFrame.current = window.requestAnimationFrame(step);
            return;
          }
          const finalDestination = getDestination();
          if (Math.abs(finalDestination - scroller.scrollTop) > 1) scroller.scrollTop = finalDestination;
          if (center) target?.focus({ preventScroll: true });
          scrollFrame.current = 0;
          scrollAbort.current?.();
          scrollAbort.current = null;
          scrollingTo.current = null;
        };
        scrollFrame.current = window.requestAnimationFrame(step);
      };

      if (sameCategoryMounted && (!anchorId || contentRef.current?.querySelector(`#${CSS.escape(anchorId)}`))) {
        runScroll();
      } else {
        scrollFrame.current = window.requestAnimationFrame(runScroll);
      }
    },
    [cancelScroll],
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
      scrollTo(next, getVisibleModuleAnchorId(result.module.id, result.parentIds, modules), true, false);
    },
    [modules, scrollTo],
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
    setSidebarCollapsed((current) => !current);
  }, []);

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
    scrollTo(
      selection,
      getVisibleModuleAnchorId(panel.module.id, index.parentIdsByModule.get(panel.module.id), modules),
      true,
      false,
    );
  }, [index.parentIdsByModule, modules, panel, scrollTo, selection]);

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

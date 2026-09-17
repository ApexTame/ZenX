import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '~/composables/useSettings';
import { Draggable } from '~/app/settings/components/Draggable';
import Changelog from '~/app/settings/components/UI/Changelog';
import Control from '~/app/settings/components/Inputs/Control';
import SettingsHeader from '~/app/settings/components/UI/Header';
import { Profile } from '~/app/settings/components/UI/Profile';
import SettingsSidebar from '~/app/settings/components/UI/Sidebar';
import { SettingsSearchResults } from '~/app/settings/components/UI/SearchResults';
import { SettingsEditor } from '~/app/settings/components/UI/Editor';
import { useCurrentUser } from '~/composables/useCurrentUser';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import type { SettingsModule, SettingsSearchResult, SettingsSelection } from '~/app/settings/settings';
import {
  Categorys,
  createSettingsCategories,
  findSettingsLocation,
  getDefaultSelection,
  getModuleAnchorId,
  getSettingsSearchResults,
  getSubcategoryAnchorId,
} from '~/app/settings/settings';

interface SettingsAppProps {
  modules: Record<string, ModuleDefinition>;
}

type SettingsPanel = { kind: 'category' } | { kind: 'profile' } | { kind: 'editor'; module: SettingsModule };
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

function SettingsApp({ modules }: SettingsAppProps): React.JSX.Element {
  const categories = useMemo(() => createSettingsCategories(modules), [modules]);
  const { open, closeSettings } = useSettings();
  const [closing, setClosing] = useState(false);
  const user = useCurrentUser();
  const { fixes: fixNotice, moduleIds: moduleNoticeIds, markSeen } = useUpdateNotices();
  const [selection, setSelection] = useState<SettingsSelection>(() => getDefaultSelection(categories));
  const [panel, setPanel] = useState<SettingsPanel>({ kind: 'category' });
  const profileOpen = panel.kind === 'profile';
  const editorModule = panel.kind === 'editor' ? panel.module : null;
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const scrollingTo = useRef<SettingsSelection | null>(null);
  const scrollReleaseTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const { category: activeCategory, subcategory: activeSubcategory } = findSettingsLocation(categories, selection);
  const isHome = activeCategory.id === Categorys.Home;
  const contentCategoryName = activeCategory.subcategories[0]?.name ?? activeCategory.name;
  const searchResults = useMemo(() => getSettingsSearchResults(categories, searchQuery), [categories, searchQuery]);
  const isSearching = Boolean(searchQuery.trim());

  const closeAnimated = (): void => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeSettings();
      setClosing(false);
      closeTimer.current = null;
    }, 160);
  };

  const scrollToSubcategory = (categoryId: number, subcategoryId: string | null): void => {
    if (scrollReleaseTimer.current !== null) window.clearTimeout(scrollReleaseTimer.current);
    scrollingTo.current = subcategoryId ? { categoryId, subcategoryId } : null;

    requestAnimationFrame(() => {
      const scroller = document.querySelector<HTMLElement>('.zenx-settings-content');

      if (!scroller) {
        scrollingTo.current = null;
        return;
      }

      if (!subcategoryId) {
        scroller.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const target = document.getElementById(getSubcategoryAnchorId(categoryId, subcategoryId));

      if (!target) {
        scrollingTo.current = null;
        return;
      }

      const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 34;
      scroller.scrollTo({ top, behavior: 'smooth' });
      scrollReleaseTimer.current = window.setTimeout(() => {
        scrollingTo.current = null;
        scrollReleaseTimer.current = null;
      }, 500);
    });
  };

  const setVisibleSubcategory = useCallback((categoryId: number, subcategoryId: string): void => {
    const target = scrollingTo.current;
    if (target && (target.categoryId !== categoryId || target.subcategoryId !== subcategoryId)) return;
    if (target) scrollingTo.current = null;

    setSelection((current) => {
      if (current.categoryId !== categoryId || current.subcategoryId === subcategoryId) return current;
      return { categoryId, subcategoryId };
    });
  }, []);

  useEffect(
    () => (): void => {
      if (scrollReleaseTimer.current !== null) window.clearTimeout(scrollReleaseTimer.current);
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!open || profileOpen || editorModule || isSearching) return;

    if (isHome) {
      if (fixNotice) markSeen(true, []);
      return;
    }

    const visibleModuleIds =
      activeSubcategory?.modules.filter((module) => moduleNoticeIds.has(module.id)).map((module) => module.id) ?? [];

    if (visibleModuleIds.length) markSeen(false, visibleModuleIds);
  }, [activeSubcategory, editorModule, fixNotice, isHome, isSearching, markSeen, moduleNoticeIds, open, profileOpen]);

  const selectCategory = (categoryId: number): void => {
    const category = categories.find((item) => item.id === categoryId);

    if (!category) return;

    const firstSubcategory = category.subcategories[0];

    setPanel({ kind: 'category' });
    setSearchQuery('');
    setSelection({ categoryId: category.id, subcategoryId: firstSubcategory?.id ?? null });
    scrollToSubcategory(category.id, firstSubcategory?.id ?? null);
  };

  const selectSubcategory = (categoryId: number, subcategoryId: string): void => {
    setPanel({ kind: 'category' });
    setSearchQuery('');
    setSelection({ categoryId, subcategoryId });
    scrollToSubcategory(categoryId, subcategoryId);
  };

  const selectProfile = (): void => {
    setPanel({ kind: 'profile' });
    setSearchQuery('');
  };

  const selectSearchResult = (result: SettingsSearchResult): void => {
    if (scrollReleaseTimer.current !== null) window.clearTimeout(scrollReleaseTimer.current);
    scrollingTo.current = { categoryId: result.categoryId, subcategoryId: result.subcategoryId };
    setPanel({ kind: 'category' });
    setSearchQuery('');
    setSelection({ categoryId: result.categoryId, subcategoryId: result.subcategoryId });

    requestAnimationFrame(() => {
      const scroller = document.querySelector<HTMLElement>('.zenx-settings-content');
      const target = document.getElementById(getModuleAnchorId(result.module.id));
      if (!scroller || !target) {
        scrollingTo.current = null;
        return;
      }

      const top =
        target.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop -
        (scroller.clientHeight - target.offsetHeight) / 2;
      scroller.scrollTo({ top, behavior: 'smooth' });
      scrollReleaseTimer.current = window.setTimeout(() => {
        scrollingTo.current = null;
        scrollReleaseTimer.current = null;
      }, 500);
    });
  };

  const toggleSidebar = useCallback((): void => {
    setSearchQuery('');
    setSidebarCollapsed((current) => {
      const collapsed = !current;
      writeSidebarCollapsed(collapsed);
      return collapsed;
    });
  }, []);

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

  if (!open) {
    return <></>;
  }

  const viewportInset = window.innerWidth <= 680 ? 10 : 24;
  const menuWidth = Math.min(960, window.innerWidth - viewportInset * 2);
  const menuHeight = Math.min(660, window.innerHeight - viewportInset * 2);
  const initialPosition = {
    x: Math.max(viewportInset, (window.innerWidth - menuWidth) / 2),
    y: Math.max(viewportInset, (window.innerHeight - menuHeight) / 2),
  };

  return (
    <div className={`zenx-settings-layer${closing ? ' closing' : ''}`}>
      <Draggable
        className="zenx-settings-menu"
        initialPosition={initialPosition}
        outsideSelector="#zenx-settings-button-root, .zenx-settings-popover, .zenx-settings-warning"
        onClose={closeAnimated}
      >
        {(startDragging) => (
          <>
            <SettingsHeader onClose={closeAnimated} onPointerDown={startDragging} />
            <div className={`zenx-settings-body${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
              <SettingsSidebar
                categories={categories}
                activeCategoryId={activeCategory.id}
                activeSubcategoryId={activeSubcategory?.id ?? null}
                activeProfile={profileOpen}
                fixNotice={fixNotice}
                moduleNoticeIds={moduleNoticeIds}
                query={searchQuery}
                collapsed={sidebarCollapsed}
                user={user}
                onCategorySelect={selectCategory}
                onSubcategorySelect={selectSubcategory}
                onProfileSelect={selectProfile}
                onQueryChange={setSearchQuery}
                onToggle={toggleSidebar}
              />

              <div className="zenx-settings-content">
                {isSearching ? (
                  <SettingsSearchResults query={searchQuery} results={searchResults} onSelect={selectSearchResult} />
                ) : editorModule ? (
                  <SettingsEditor module={editorModule} onClose={() => setPanel({ kind: 'category' })} />
                ) : (
                  <div className="zenx-settings-group">
                    <h2>{profileOpen ? 'Profile' : isHome ? 'Changelog' : contentCategoryName}</h2>
                    {profileOpen ? (
                      <Profile user={user} />
                    ) : isHome ? (
                      <Changelog />
                    ) : activeCategory.subcategories.length ? (
                      <Control
                        categoryId={activeCategory.id}
                        categoryName={activeCategory.name}
                        subcategories={activeCategory.subcategories}
                        definitions={modules}
                        moduleNoticeIds={moduleNoticeIds}
                        onVisibleSubcategoryChange={setVisibleSubcategory}
                        onEditorOpen={(module) => setPanel({ kind: 'editor', module })}
                      />
                    ) : (
                      <div className="zenx-settings-empty">No modules in this category yet.</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </Draggable>
    </div>
  );
}

export default SettingsApp;

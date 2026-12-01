import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useSettings } from '~/composables/useSettings';
import { Draggable } from '~/UI/Draggable';
import Changelog from '~/app/settings/components/Changelog';
import SettingsControls from '~/app/settings/components/SettingsControls';
import SettingsHeader from '~/app/settings/components/SettingsHeader';
import { Profile } from '~/app/settings/components/Profile';
import SettingsSidebar from '~/app/settings/components/SettingsSidebar';
import { SettingsSearchResults } from '~/app/settings/components/SettingsSearchResults';
import { SettingsEditor } from '~/app/settings/components/SettingsEditor';
import { useSettingsNavigation } from '~/app/settings/useSettingsNavigation';
import { useCurrentUser } from '~/composables/useCurrentUser';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import type { SettingsSearchResult } from '~/app/settings/settings';
import { Categories } from '~/app/settings/settings';

interface SettingsAppProps {
  modules: Record<string, ModuleDefinition>;
}

interface SettingsModalProps {
  modules: Record<string, ModuleDefinition>;
  navigation: ReturnType<typeof useSettingsNavigation>;
  onCloseSettings: () => void;
}

const focusableSettingsControl =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]';

function wrapSettingsFocus(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const dialog = event.currentTarget;
  if (!(event.target instanceof Node) || !dialog.contains(event.target)) return;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSettingsControl));
  const isTabStop = (control: HTMLElement): boolean =>
    !control.closest('[inert]') && control.tabIndex >= 0 && control.getClientRects().length > 0;
  const first = controls.find(isTabStop);
  const last = controls.findLast(isTabStop);
  if (event.shiftKey && (event.target === first || event.target === dialog)) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && event.target === last) {
    event.preventDefault();
    first?.focus();
  }
}

function SettingsModal({ modules, navigation, onCloseSettings }: SettingsModalProps): React.JSX.Element {
  const {
    categories,
    categoryById,
    panel,
    searchQuery,
    searchResults,
    sidebarCollapsed,
    contentRef,
    activeCategory,
    activeSubcategory,
    selectCategory,
    selectSubcategory,
    selectProfile,
    selectSearchResult,
    setSearchQuery,
    setVisibleSubcategory,
    toggleSidebar,
    openEditor,
    closeEditor,
  } = navigation;
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const user = useCurrentUser();
  const { fixes: fixNotice, moduleIds: moduleNoticeIds, markSeen } = useUpdateNotices();
  const profileOpen = panel.kind === 'profile';
  const editorModule = panel.kind === 'editor' ? panel.module : null;
  const isHome = activeCategory.id === Categories.Home;
  const isSearching = Boolean(searchQuery.trim());
  const showingCategoryControls =
    !isSearching && !editorModule && !profileOpen && !isHome && activeCategory.subcategories.length > 0;
  // Keep visited category control trees cached while the dialog is open; closing settings releases them.
  const [mountedCategoryIds, setMountedCategoryIds] = useState<number[]>(() =>
    showingCategoryControls ? [activeCategory.id] : [],
  );

  const rememberCategory = useCallback(
    (categoryId: number): void => {
      const category = categoryById.get(categoryId);
      if (!category || !category.subcategories.length) return;
      setMountedCategoryIds((current) => (current.includes(categoryId) ? current : [...current, categoryId]));
    },
    [categoryById],
  );

  const handleSelectCategory = useCallback(
    (categoryId: number): void => {
      rememberCategory(categoryId);
      selectCategory(categoryId);
    },
    [rememberCategory, selectCategory],
  );

  const handleSelectSubcategory = useCallback(
    (categoryId: number, subcategoryId: string): void => {
      rememberCategory(categoryId);
      selectSubcategory(categoryId, subcategoryId);
    },
    [rememberCategory, selectSubcategory],
  );

  const handleSelectSearchResult = useCallback(
    (result: SettingsSearchResult): void => {
      rememberCategory(result.categoryId);
      selectSearchResult(result);
    },
    [rememberCategory, selectSearchResult],
  );

  const closeAnimated = useCallback((): void => {
    if (closing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onCloseSettings();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      onCloseSettings();
      setClosing(false);
      closeTimer.current = 0;
    }, 160);
  }, [closing, onCloseSettings]);

  const openFirstSearchResult = useCallback((): void => {
    const result = searchResults[0];
    if (result) handleSelectSearchResult(result);
  }, [handleSelectSearchResult, searchResults]);

  const focusFirstSearchResult = useCallback((): void => {
    contentRef.current?.querySelector<HTMLButtonElement>('.zenx-options-results button')?.focus();
  }, [contentRef]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return (): void => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  const handleModulesSeen = useCallback(
    (moduleIds: string[]): void => {
      markSeen(false, moduleIds);
    },
    [markSeen],
  );

  useEffect(() => {
    if (profileOpen || editorModule || isSearching) return;

    if (isHome) {
      if (fixNotice) markSeen(true, []);
      return;
    }

    const visibleModuleIds =
      activeSubcategory?.modules.filter((module) => moduleNoticeIds.has(module.id)).map((module) => module.id) ?? [];

    if (visibleModuleIds.length) markSeen(false, visibleModuleIds);
  }, [activeSubcategory, editorModule, fixNotice, isHome, isSearching, markSeen, moduleNoticeIds, profileOpen]);

  const renderedCategoryIds =
    showingCategoryControls && !mountedCategoryIds.includes(activeCategory.id)
      ? [...mountedCategoryIds, activeCategory.id]
      : mountedCategoryIds;

  let title: string | undefined;
  let content: ReactNode = null;
  if (isSearching) {
    content = <SettingsSearchResults query={searchQuery} results={searchResults} onSelect={handleSelectSearchResult} />;
  } else if (editorModule) {
    content = <SettingsEditor module={editorModule} onClose={closeEditor} />;
  } else if (profileOpen) {
    content = <Profile user={user} />;
  } else if (isHome) {
    title = 'Changelog';
    content = <Changelog />;
  } else {
    title = activeCategory.name;
    if (!activeCategory.subcategories.length) {
      content = <p>No modules in this category yet.</p>;
    }
  }

  const activeSubcategoryIndex = activeSubcategory
    ? activeCategory.subcategories.findIndex((subcategory) => subcategory.id === activeSubcategory.id)
    : 0;

  return (
    <div className="zenx-options-layer" data-closing={closing || undefined}>
      <Draggable
        className="zenx-options"
        keepInViewport
        outsideSelector=".zenx-options-button, [data-zenx-settings-popover], .zenx-options-warning"
        onClose={closeAnimated}
      >
        {(startDragging) => (
          <div ref={dialogRef} role="dialog" aria-label="ZenX Settings" tabIndex={-1} onKeyDown={wrapSettingsFocus}>
            <SettingsHeader onClose={closeAnimated} onPointerDown={startDragging} />
            <div data-collapsed={sidebarCollapsed || undefined}>
              <SettingsSidebar
                categories={categories}
                activeCategoryId={activeCategory.id}
                activeSubcategoryId={activeSubcategory?.id ?? null}
                activeProfile={profileOpen}
                fixNotice={fixNotice}
                moduleNoticeIds={moduleNoticeIds}
                user={user}
                query={searchQuery}
                collapsed={sidebarCollapsed}
                onCategorySelect={handleSelectCategory}
                onSubcategorySelect={handleSelectSubcategory}
                onProfileSelect={selectProfile}
                onQueryChange={setSearchQuery}
                onToggle={toggleSidebar}
                onOpenFirstResult={openFirstSearchResult}
                onFocusFirstResult={focusFirstSearchResult}
              />

              <div ref={contentRef} className="zenx-options-content">
                {title && <h2>{title}</h2>}
                {content}
                {renderedCategoryIds.map((categoryId) => {
                  const category = categoryById.get(categoryId);
                  if (!category || !category.subcategories.length) return null;
                  const isVisible = showingCategoryControls && category.id === activeCategory.id;
                  return (
                    <div key={category.id} hidden={!isVisible} inert={!isVisible}>
                      <SettingsControls
                        categoryId={category.id}
                        categoryName={category.name}
                        subcategories={category.subcategories}
                        definitions={modules}
                        moduleNoticeIds={moduleNoticeIds}
                        active={isVisible}
                        needsAllSections={isVisible && activeSubcategoryIndex > 1}
                        onVisibleSubcategoryChange={setVisibleSubcategory}
                        onModulesSeen={handleModulesSeen}
                        onEditorOpen={openEditor}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Draggable>
    </div>
  );
}

function SettingsApp({ modules }: SettingsAppProps): React.JSX.Element | null {
  const { open, closeSettings } = useSettings();
  const navigation = useSettingsNavigation(modules, open);

  if (!open) return null;
  return <SettingsModal modules={modules} navigation={navigation} onCloseSettings={closeSettings} />;
}

export default SettingsApp;

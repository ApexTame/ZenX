import { useEffect, useRef, useState } from 'react';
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
import { Categorys } from '~/app/settings/settings';

interface SettingsAppProps {
  modules: Record<string, ModuleDefinition>;
}

const focusableSettingsControl =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]';

function wrapSettingsFocus(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const dialog = event.currentTarget;
  if (!(event.target instanceof Node) || !dialog.contains(event.target)) return;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSettingsControl));
  const isTabStop = (control: HTMLElement): boolean => control.tabIndex >= 0 && control.getClientRects().length > 0;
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

function SettingsApp({ modules }: SettingsAppProps): React.JSX.Element {
  const { open, closeSettings } = useSettings();
  const {
    categories,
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
  } = useSettingsNavigation(modules, open);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const user = useCurrentUser();
  const { fixes: fixNotice, moduleIds: moduleNoticeIds, markSeen } = useUpdateNotices();
  const profileOpen = panel.kind === 'profile';
  const editorModule = panel.kind === 'editor' ? panel.module : null;
  const isHome = activeCategory.id === Categorys.Home;
  const isSearching = Boolean(searchQuery.trim());

  const closeAnimated = (): void => {
    if (closing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      closeSettings();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeSettings();
      setClosing(false);
      closeTimer.current = 0;
    }, 160);
  };

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return (): void => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open]);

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

  if (!open) return <></>;

  let title: string | undefined;
  let content: ReactNode;
  if (isSearching) {
    content = <SettingsSearchResults query={searchQuery} results={searchResults} onSelect={selectSearchResult} />;
  } else if (editorModule) {
    content = <SettingsEditor module={editorModule} onClose={closeEditor} />;
  } else if (profileOpen) {
    content = <Profile user={user} />;
  } else if (isHome) {
    title = 'Changelog';
    content = <Changelog />;
  } else {
    title = activeCategory.name;
    content = activeCategory.subcategories.length ? (
      <SettingsControls
        categoryId={activeCategory.id}
        categoryName={activeCategory.name}
        subcategories={activeCategory.subcategories}
        definitions={modules}
        moduleNoticeIds={moduleNoticeIds}
        onVisibleSubcategoryChange={setVisibleSubcategory}
        onEditorOpen={openEditor}
      />
    ) : (
      <div className="zenx-settings-empty">No modules in this category yet.</div>
    );
  }

  return (
    <div className={`zenx-settings-layer${closing ? ' closing' : ''}`}>
      <Draggable
        className="zenx-settings-menu"
        keepInViewport
        outsideSelector=".zenx-settings-button, .zenx-settings-popover, .zenx-settings-warning"
        onClose={closeAnimated}
      >
        {(startDragging) => (
          <div
            ref={dialogRef}
            className="zenx-settings-dialog"
            role="dialog"
            aria-label="ZenX Settings"
            tabIndex={-1}
            onKeyDown={wrapSettingsFocus}
          >
            <SettingsHeader onClose={closeAnimated} onPointerDown={startDragging} />
            <div className={`zenx-settings-body${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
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
                onCategorySelect={selectCategory}
                onSubcategorySelect={selectSubcategory}
                onProfileSelect={selectProfile}
                onQueryChange={setSearchQuery}
                onToggle={toggleSidebar}
                onOpenFirstResult={() => {
                  const result = searchResults[0];
                  if (result) selectSearchResult(result);
                }}
                onFocusFirstResult={() =>
                  contentRef.current?.querySelector<HTMLButtonElement>('.zenx-settings-search-result')?.focus()
                }
              />

              <div ref={contentRef} className="zenx-settings-content">
                {title && <h2 className="zenx-settings-content-title">{title}</h2>}
                {content}
              </div>
            </div>
          </div>
        )}
      </Draggable>
    </div>
  );
}

export default SettingsApp;

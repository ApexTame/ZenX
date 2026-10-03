import { useEffect, useRef, useState } from 'react';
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
  const user = useCurrentUser();
  const { fixes: fixNotice, moduleIds: moduleNoticeIds, markSeen } = useUpdateNotices();
  const profileOpen = panel.kind === 'profile';
  const editorModule = panel.kind === 'editor' ? panel.module : null;
  const isHome = activeCategory.id === Categorys.Home;
  const contentCategoryName = activeCategory.subcategories[0]?.name ?? activeCategory.name;
  const isSearching = Boolean(searchQuery.trim());

  const closeAnimated = (): void => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeSettings();
      setClosing(false);
      closeTimer.current = 0;
    }, 160);
  };

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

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
        outsideSelector=".zenx-settings-button, .zenx-settings-popover, .zenx-settings-warning"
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

              <div ref={contentRef} className="zenx-settings-content">
                {isSearching ? (
                  <SettingsSearchResults query={searchQuery} results={searchResults} onSelect={selectSearchResult} />
                ) : editorModule ? (
                  <SettingsEditor module={editorModule} onClose={closeEditor} />
                ) : (
                  <div className="zenx-settings-group">
                    <h2>{profileOpen ? 'Profile' : isHome ? 'Changelog' : contentCategoryName}</h2>
                    {profileOpen ? (
                      <Profile user={user} />
                    ) : isHome ? (
                      <Changelog />
                    ) : activeCategory.subcategories.length ? (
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

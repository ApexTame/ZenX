import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '~/composables/useSettings';
import { Draggable } from '~/app/settings/components/Draggable';
import Changelog from '~/app/settings/components/UI/Changelog';
import Control from '~/app/settings/components/Inputs/Control';
import SettingsHeader from '~/app/settings/components/UI/Header';
import { Profile } from '~/app/settings/components/UI/Profile';
import SettingsSidebar from '~/app/settings/components/UI/Sidebar';
import { SettingsEditor } from '~/app/settings/components/UI/Editor';
import { useCurrentUser } from '~/composables/useCurrentUser';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import type { ModuleDefinition } from '~/common/DefineModule';
import type { SettingsModule, SettingsSelection } from '~/app/settings/settings';
import {
  Categorys,
  createSettingsCategories,
  findSettingsLocation,
  getDefaultSelection,
  getSubcategoryAnchorId,
} from '~/app/settings/settings';

interface SettingsAppProps {
  modules: Record<string, ModuleDefinition>;
}

function SettingsApp({ modules }: SettingsAppProps): React.JSX.Element {
  const categories = useMemo(() => createSettingsCategories(modules), [modules]);
  const { open, closeSettings } = useSettings();
  const [closing, setClosing] = useState(false);
  const user = useCurrentUser();
  const { fixes: fixNotice, moduleIds: moduleNoticeIds, markSeen } = useUpdateNotices();
  const [selection, setSelection] = useState<SettingsSelection>(() => getDefaultSelection(categories));
  const [profileOpen, setProfileOpen] = useState(false);
  const [editorModule, setEditorModule] = useState<SettingsModule | null>(null);
  const scrollingTo = useRef<SettingsSelection | null>(null);
  const scrollReleaseTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const { category: activeCategory, subcategory: activeSubcategory } = findSettingsLocation(categories, selection);
  const isHome = activeCategory.id === Categorys.Home;
  const contentCategoryName = activeCategory.subcategories[0]?.name ?? activeCategory.name;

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
    if (!open || profileOpen || editorModule) return;

    if (isHome) {
      if (fixNotice) markSeen(true, []);
      return;
    }

    const visibleModuleIds =
      activeSubcategory?.modules.filter((module) => moduleNoticeIds.has(module.id)).map((module) => module.id) ?? [];

    if (visibleModuleIds.length) markSeen(false, visibleModuleIds);
  }, [activeSubcategory, editorModule, fixNotice, isHome, markSeen, moduleNoticeIds, open, profileOpen]);

  const selectCategory = (categoryId: number): void => {
    const category = categories.find((item) => item.id === categoryId);

    if (!category) return;

    const firstSubcategory = category.subcategories[0];

    setProfileOpen(false);
    setEditorModule(null);
    setSelection({ categoryId: category.id, subcategoryId: firstSubcategory?.id ?? null });
    scrollToSubcategory(category.id, firstSubcategory?.id ?? null);
  };

  const selectSubcategory = (categoryId: number, subcategoryId: string): void => {
    setProfileOpen(false);
    setEditorModule(null);
    setSelection({ categoryId, subcategoryId });
    scrollToSubcategory(categoryId, subcategoryId);
  };

  const selectProfile = (): void => {
    setEditorModule(null);
    setProfileOpen(true);
  };

  if (!open) {
    return <></>;
  }

  const viewportInset = window.innerWidth <= 680 ? 10 : 24;
  const menuWidth = Math.min(920, window.innerWidth - viewportInset * 2);
  const menuHeight = Math.min(635, window.innerHeight - viewportInset * 2);
  const initialPosition = {
    x: Math.max(viewportInset, (window.innerWidth - menuWidth) / 2),
    y: Math.max(viewportInset, (window.innerHeight - menuHeight) / 2),
  };

  return (
    <div className={`zenx-settings-layer${closing ? ' closing' : ''}`}>
      <Draggable
        className="zenx-settings-window"
        initialPosition={initialPosition}
        outsideSelector="#zenx-settings-button-root, .zenx-settings-popover"
        onClose={closeAnimated}
      >
        {(startDragging) => (
          <>
            <SettingsHeader onClose={closeAnimated} onPointerDown={startDragging} />
            <div className="zenx-settings-body">
              <SettingsSidebar
                categories={categories}
                activeCategoryId={activeCategory.id}
                activeSubcategoryId={activeSubcategory?.id ?? null}
                activeProfile={profileOpen}
                fixNotice={fixNotice}
                moduleNoticeIds={moduleNoticeIds}
                user={user}
                onCategorySelect={selectCategory}
                onSubcategorySelect={selectSubcategory}
                onProfileSelect={selectProfile}
              />

              <div className="zenx-settings-content">
                {editorModule ? (
                  <SettingsEditor module={editorModule} onClose={() => setEditorModule(null)} />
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
                        onEditorOpen={setEditorModule}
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

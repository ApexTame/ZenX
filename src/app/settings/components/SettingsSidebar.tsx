import { memo, useEffect, useRef } from 'react';
import { SettingsCategoryItem } from '~/app/settings/components/SettingsCategoryItem';
import ChevronRightIcon from '~/assets/Icons/ControlIcons/ChevronRightIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import SidebarToggleIcon from '~/assets/Icons/ControlIcons/SidebarToggleIcon';
import { Categories } from '~/app/settings/settings';
import type { SettingsCategory } from '~/app/settings/settings';
import type { CurrentUser } from '~/types/user';
import { Avatar } from '~/UI/Avatar';

interface SettingsSidebarProps {
  categories: SettingsCategory[];
  activeCategoryId: number;
  activeSubcategoryId: string | null;
  activeProfile: boolean;
  fixNotice: boolean;
  moduleNoticeIds: Set<string>;
  user: CurrentUser | null;
  query: string;
  collapsed: boolean;
  onCategorySelect: (categoryId: number) => void;
  onSubcategorySelect: (categoryId: number, subcategoryId: string) => void;
  onProfileSelect: () => void;
  onQueryChange: (query: string) => void;
  onToggle: () => void;
  onOpenFirstResult: () => void;
  onFocusFirstResult: () => void;
}

const SettingsSidebar = memo(function SettingsSidebar({
  categories,
  activeCategoryId,
  activeSubcategoryId,
  activeProfile,
  fixNotice,
  moduleNoticeIds,
  user,
  query,
  collapsed,
  onCategorySelect,
  onSubcategorySelect,
  onProfileSelect,
  onQueryChange,
  onToggle,
  onOpenFirstResult,
  onFocusFirstResult,
}: SettingsSidebarProps): React.JSX.Element {
  const search = useRef<HTMLInputElement>(null);
  const focusAfterExpand = useRef(false);

  useEffect(() => {
    if (collapsed || !focusAfterExpand.current) return;
    focusAfterExpand.current = false;
    search.current?.focus();
  }, [collapsed]);

  const clearSearch = (): void => {
    onQueryChange('');
    search.current?.focus();
  };

  return (
    <div className="zenx-settings-sidebar" role="navigation" aria-label="ZenX settings">
      <div>
        <div>
          <label htmlFor="zenx-settings-search">
            <SearchIcon aria-hidden="true" />
          </label>
          <input
            id="zenx-settings-search"
            ref={search}
            type="search"
            value={query}
            placeholder="Search settings"
            aria-label="Search settings"
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || !query.trim()) return;
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                clearSearch();
              } else if (event.key === 'Enter') {
                event.preventDefault();
                onOpenFirstResult();
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                onFocusFirstResult();
              }
            }}
          />
          {query && (
            <button type="button" aria-label="Clear settings search" onClick={clearSearch}>
              <CloseIcon aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="Search settings"
          title="Search settings"
          onClick={() => {
            focusAfterExpand.current = true;
            onToggle();
          }}
        >
          <SearchIcon aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={collapsed ? 'Expand settings sidebar' : 'Collapse settings sidebar'}
          aria-controls="zenx-settings-navigation"
          aria-expanded={!collapsed}
          aria-keyshortcuts="Control+B"
          title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          onClick={onToggle}
        >
          <SidebarToggleIcon aria-hidden="true" />
        </button>
      </div>
      <div id="zenx-settings-navigation">
        {categories.map((category) => (
          <SettingsCategoryItem
            key={category.id}
            category={category}
            isActive={!activeProfile && category.id === activeCategoryId}
            activeSubcategoryId={activeSubcategoryId}
            moduleNoticeIds={moduleNoticeIds}
            hasCategoryNotice={
              (category.id === Categories.Home && fixNotice) ||
              category.subcategories.some((subcategory) =>
                subcategory.modules.some((module) => moduleNoticeIds.has(module.id)),
              )
            }
            onSelect={onCategorySelect}
            onSubcategorySelect={onSubcategorySelect}
          />
        ))}
      </div>
      <button
        type="button"
        aria-current={activeProfile ? 'page' : undefined}
        aria-label="Profile"
        title="Profile"
        onClick={onProfileSelect}
      >
        <Avatar
          userId={user?.id ?? 0}
          username={user?.username ?? 'Profile'}
          profileImageUrl={user?.profileImageUrl ?? null}
          loading={!user}
        />
        <span>{user?.username ?? 'Profile'}</span>
        <ChevronRightIcon aria-hidden="true" />
      </button>
    </div>
  );
});

export default SettingsSidebar;

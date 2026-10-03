import { SettingsCategoryItem } from '~/app/settings/components/SettingsCategoryItem';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import ChevronRightIcon from '~/assets/Icons/ControlIcons/ChevronRightIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import SidebarToggleIcon from '~/assets/Icons/ControlIcons/SidebarToggleIcon';
import { Categorys } from '~/app/settings/settings';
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
  query: string;
  collapsed: boolean;
  user: CurrentUser | null;
  onCategorySelect: (categoryId: number) => void;
  onSubcategorySelect: (categoryId: number, subcategoryId: string) => void;
  onProfileSelect: () => void;
  onQueryChange: (query: string) => void;
  onToggle: () => void;
}

export default function SettingsSidebar({
  categories,
  activeCategoryId,
  activeSubcategoryId,
  activeProfile,
  fixNotice,
  moduleNoticeIds,
  query,
  collapsed,
  user,
  onCategorySelect,
  onSubcategorySelect,
  onProfileSelect,
  onQueryChange,
  onToggle,
}: SettingsSidebarProps): React.JSX.Element {
  return (
    <div className={`zenx-settings-sidebar${collapsed ? ' collapsed' : ''}`}>
      <div className="zenx-settings-sidebar-top">
        <label className="zenx-settings-sidebar-search">
          <SearchIcon />
          <input
            value={query}
            placeholder="Search"
            aria-label="Search settings"
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onQueryChange('');
            }}
          />
          {query && (
            <button aria-label="Clear settings search" onClick={() => onQueryChange('')}>
              <CloseIcon />
            </button>
          )}
        </label>
        <button
          className="zenx-settings-sidebar-toggle"
          aria-label={collapsed ? 'Expand settings sidebar' : 'Collapse settings sidebar'}
          aria-expanded={!collapsed}
          aria-keyshortcuts="Control+B"
          title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`}
          onClick={onToggle}
        >
          <SidebarToggleIcon />
        </button>
      </div>
      <div className="zenx-settings-sidebar-list">
        {categories.map((category) => (
          <SettingsCategoryItem
            key={category.id}
            category={category}
            isActive={!activeProfile && category.id === activeCategoryId}
            activeSubcategoryId={activeSubcategoryId}
            moduleNoticeIds={moduleNoticeIds}
            hasCategoryNotice={
              (category.id === Categorys.Home && fixNotice) ||
              category.subcategories.some((subcategory) =>
                subcategory.modules.some((module) => moduleNoticeIds.has(module.id)),
              )
            }
            collapsed={collapsed}
            onSelect={onCategorySelect}
            onSubcategorySelect={onSubcategorySelect}
          />
        ))}
      </div>
      <button
        className={`zenx-settings-user${activeProfile ? ' active' : ''}`}
        aria-current={activeProfile ? 'page' : undefined}
        title={collapsed ? (user?.username ?? 'Profile') : undefined}
        onClick={onProfileSelect}
      >
        <Avatar
          className="zenx-settings-user-avatar"
          userId={user?.id ?? 0}
          username={user?.username ?? 'Profile'}
          profileImageUrl={user?.profileImageUrl ?? null}
          loading={!user}
        />
        <span className="zenx-settings-user-name">{user?.username ?? 'Profile'}</span>
        <ChevronRightIcon className="zenx-settings-user-arrow" />
      </button>
    </div>
  );
}

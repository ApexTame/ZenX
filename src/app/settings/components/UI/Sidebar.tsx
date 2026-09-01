import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import ChevronRightIcon from '~/assets/Icons/ControlIcons/ChevronRightIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import SidebarToggleIcon from '~/assets/Icons/ControlIcons/SidebarToggleIcon';
import ChatIcon from '~/assets/Icons/SettingsIcons/ChatIcon';
import AppearanceIcon from '~/assets/Icons/SettingsIcons/AppearanceIcon';
import HomeIcon from '~/assets/Icons/SettingsIcons/HomeIcon';
import LayoutIcon from '~/assets/Icons/SettingsIcons/LayoutIcon';
import VideoIcon from '~/assets/Icons/SettingsIcons/VideoIcon';
import { Categorys } from '~/app/settings/settings';
import type { SettingsCategory } from '~/app/settings/settings';
import type { CurrentUser } from '~/types/user';
import { Avatar } from '~/app/settings/components/Avatar';
import { UpdateDot } from '~/app/settings/components/UpdateDot';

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
  const getIcon = (categoryId: number): React.JSX.Element => {
    if (categoryId === Categorys.Home) return <HomeIcon />;
    if (categoryId === Categorys.Appearance) return <AppearanceIcon />;
    if (categoryId === Categorys.Chat) return <ChatIcon />;
    if (categoryId === Categorys.Layout) return <LayoutIcon />;
    return <VideoIcon />;
  };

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
        {categories.map((category) => {
          const isActive = !activeProfile && category.id === activeCategoryId;
          const hasSubcategories = category.subcategories.length > 0;
          const hasCategoryNotice =
            (category.id === Categorys.Home && fixNotice) ||
            category.subcategories.some((subcategory) =>
              subcategory.modules.some((module) => moduleNoticeIds.has(module.id)),
            );

          return (
            <div className="zenx-settings-category" key={category.id}>
              <button
                className={`zenx-settings-category-button${isActive ? ' active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                aria-expanded={isActive}
                title={collapsed ? category.name : undefined}
                onClick={() => onCategorySelect(category.id)}
              >
                {getIcon(category.id)}
                <span className="zenx-settings-category-label">
                  {category.name}
                  {hasCategoryNotice && <UpdateDot />}
                </span>
                {hasSubcategories && <ChevronDownIcon className="zenx-settings-category-arrow" />}
              </button>

              {isActive && hasSubcategories && (
                <div className="zenx-settings-category-items">
                  {category.subcategories.map((subcategory) => {
                    const isSubcategoryActive = subcategory.id === activeSubcategoryId;
                    const hasSubcategoryNotice = subcategory.modules.some((module) => moduleNoticeIds.has(module.id));

                    return (
                      <button
                        className={`zenx-settings-subcategory${isSubcategoryActive ? ' active' : ''}`}
                        aria-current={isSubcategoryActive ? 'page' : undefined}
                        key={subcategory.id}
                        onClick={() => onSubcategorySelect(category.id, subcategory.id)}
                      >
                        <span>
                          {subcategory.name}
                          {hasSubcategoryNotice && <UpdateDot />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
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

import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import ChatIcon from '~/assets/Icons/global/ChatIcon';
import GeneralIcon from '~/assets/Icons/global/GeneralIcon';
import HomeIcon from '~/assets/Icons/global/HomeIcon';
import VideoIcon from '~/assets/Icons/global/VideoIcon';
import XIcon from '~/assets/Icons/global/XIcon';
import { useState } from 'react';
import type { SettingsCategory } from '~/app/settings/settings';
import type { CurrentUser } from '~/types/user';

interface SettingsSidebarProps {
  categories: SettingsCategory[];
  activeCategoryId: number;
  activeSubcategoryId: string | null;
  activeProfile: boolean;
  user: CurrentUser | null;
  onCategorySelect: (categoryId: number) => void;
  onSubcategorySelect: (categoryId: number, subcategoryId: string) => void;
  onProfileSelect: () => void;
}

export default function SettingsSidebar({
  categories,
  activeCategoryId,
  activeSubcategoryId,
  activeProfile,
  user,
  onCategorySelect,
  onSubcategorySelect,
  onProfileSelect,
}: SettingsSidebarProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const search = query.trim().toLocaleLowerCase();
  const visibleCategories = categories
    .map((category) => ({
      ...category,
      subcategories: category.subcategories.filter(
        (subcategory) =>
          !search ||
          category.name.toLocaleLowerCase().includes(search) ||
          subcategory.name.toLocaleLowerCase().includes(search) ||
          subcategory.modules.some(
            (module) =>
              module.label.toLocaleLowerCase().includes(search) ||
              module.description.toLocaleLowerCase().includes(search),
          ),
      ),
    }))
    .filter(
      (category) => !search || category.name.toLocaleLowerCase().includes(search) || category.subcategories.length,
    );

  const getIcon = (categoryId: number): React.JSX.Element => {
    if (categoryId === 1) return <HomeIcon />;
    if (categoryId === 2) return <GeneralIcon />;
    if (categoryId === 3) return <ChatIcon />;
    return <VideoIcon />;
  };

  return (
    <div className="zenx-settings-sidebar">
      <label className="zenx-settings-sidebar-search">
        <Search />
        <input
          value={query}
          placeholder="Search"
          aria-label="settings"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button aria-label="Clear settings search" onClick={() => setQuery('')}>
            <XIcon />
          </button>
        )}
      </label>
      <div className="zenx-settings-sidebar-list">
        {visibleCategories.map((category) => {
          const isActive = !activeProfile && category.id === activeCategoryId;
          const hasSubcategories = category.subcategories.length > 0;

          return (
            <div className="zenx-settings-category" key={category.id}>
              <button
                className={`zenx-settings-category-button${isActive ? ' active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                aria-expanded={isActive}
                onClick={() => onCategorySelect(category.id)}
              >
                {getIcon(category.id)}
                <span>{category.name}</span>
                {hasSubcategories && <ChevronDown className="zenx-settings-category-arrow" />}
              </button>

              {isActive && hasSubcategories && (
                <div className="zenx-settings-category-items">
                  {category.subcategories.map((subcategory) => {
                    const isSubcategoryActive = subcategory.id === activeSubcategoryId;

                    return (
                      <button
                        className={`zenx-settings-subcategory${isSubcategoryActive ? ' active' : ''}`}
                        aria-current={isSubcategoryActive ? 'page' : undefined}
                        key={subcategory.id}
                        onClick={() => onSubcategorySelect(category.id, subcategory.id)}
                      >
                        {subcategory.name}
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
        onClick={onProfileSelect}
      >
        <span className="zenx-settings-user-avatar">
          {user?.profileImageUrl && !avatarFailed ? (
            <img src={user.profileImageUrl} alt="" referrerPolicy="no-referrer" onError={() => setAvatarFailed(true)} />
          ) : (
            (user?.username.slice(0, 1).toUpperCase() ?? '?')
          )}
        </span>
        <span className="zenx-settings-user-name">{user?.username ?? 'Profile'}</span>
        <ChevronRight className="zenx-settings-user-arrow" />
      </button>
    </div>
  );
}

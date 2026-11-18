import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import ChatIcon from '~/assets/Icons/SettingsIcons/ChatIcon';
import AppearanceIcon from '~/assets/Icons/SettingsIcons/AppearanceIcon';
import HomeIcon from '~/assets/Icons/SettingsIcons/HomeIcon';
import LayoutIcon from '~/assets/Icons/SettingsIcons/LayoutIcon';
import VideoIcon from '~/assets/Icons/SettingsIcons/VideoIcon';
import { Categorys } from '~/app/settings/settings';
import type { SettingsCategory } from '~/app/settings/settings';
import { UpdateDot } from '~/app/settings/components/UpdateDot';

interface SettingsCategoryItemProps {
  category: SettingsCategory;
  isActive: boolean;
  activeSubcategoryId: string | null;
  moduleNoticeIds: Set<string>;
  hasCategoryNotice: boolean;
  onSelect: (id: number) => void;
  onSubcategorySelect: (categoryId: number, subcategoryId: string) => void;
}

function CategoryIcon({ categoryId }: { categoryId: number }): React.JSX.Element {
  if (categoryId === Categorys.Home) return <HomeIcon />;
  if (categoryId === Categorys.Appearance) return <AppearanceIcon />;
  if (categoryId === Categorys.Chat) return <ChatIcon />;
  if (categoryId === Categorys.Layout) return <LayoutIcon />;
  return <VideoIcon />;
}

export function SettingsCategoryItem({
  category,
  isActive,
  activeSubcategoryId,
  moduleNoticeIds,
  hasCategoryNotice,
  onSelect,
  onSubcategorySelect,
}: SettingsCategoryItemProps): React.JSX.Element {
  const hasSubcategories = category.subcategories.length > 0;
  return (
    <div className="zenx-settings-category">
      <button
        className={`zenx-settings-category-button${isActive ? ' active' : ''}`}
        aria-current={isActive ? 'page' : undefined}
        aria-expanded={hasSubcategories ? isActive : undefined}
        aria-label={category.name}
        title={category.name}
        onClick={() => onSelect(category.id)}
      >
        <CategoryIcon categoryId={category.id} />
        <span className="zenx-settings-category-label">
          {category.name}
          {hasCategoryNotice && <UpdateDot />}
        </span>
        {hasSubcategories && <ChevronDownIcon className="zenx-settings-category-arrow" aria-hidden="true" />}
      </button>

      {isActive && hasSubcategories && (
        <div className="zenx-settings-category-items">
          <div className="zenx-settings-category-links">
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
        </div>
      )}
    </div>
  );
}

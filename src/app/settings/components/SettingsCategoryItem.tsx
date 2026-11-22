import { memo } from 'react';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import ChatIcon from '~/assets/Icons/SettingsIcons/ChatIcon';
import AppearanceIcon from '~/assets/Icons/SettingsIcons/AppearanceIcon';
import HomeIcon from '~/assets/Icons/SettingsIcons/HomeIcon';
import LayoutIcon from '~/assets/Icons/SettingsIcons/LayoutIcon';
import VideoIcon from '~/assets/Icons/SettingsIcons/VideoIcon';
import { Categories } from '~/app/settings/settings';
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
  if (categoryId === Categories.Home) return <HomeIcon />;
  if (categoryId === Categories.Appearance) return <AppearanceIcon />;
  if (categoryId === Categories.Chat) return <ChatIcon />;
  if (categoryId === Categories.Layout) return <LayoutIcon />;
  return <VideoIcon />;
}

export const SettingsCategoryItem = memo(function SettingsCategoryItem({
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
    <div>
      <button
        type="button"
        aria-current={isActive ? 'page' : undefined}
        aria-expanded={hasSubcategories ? isActive : undefined}
        aria-label={category.name}
        title={category.name}
        onClick={() => onSelect(category.id)}
      >
        <CategoryIcon categoryId={category.id} />
        <span>
          {category.name}
          {hasCategoryNotice && <UpdateDot />}
        </span>
        {hasSubcategories && <ChevronDownIcon aria-hidden="true" />}
      </button>

      {isActive && hasSubcategories && (
        <div>
          <div>
            {category.subcategories.map((subcategory) => {
              const isSubcategoryActive = subcategory.id === activeSubcategoryId;
              const hasSubcategoryNotice = subcategory.modules.some((module) => moduleNoticeIds.has(module.id));

              return (
                <button
                  type="button"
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
});

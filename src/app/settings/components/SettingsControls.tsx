import { ModuleControl } from '~/app/settings/components/ModuleControl';
import { EditorControl } from '~/app/settings/components/EditorControl';
import { useSettingsSubcategoryScroll } from '~/app/settings/useSettingsSubcategoryScroll';
import type { SettingsModule, SettingsSubcategory } from '~/app/settings/settings';
import { getSubcategoryAnchorId, isPrimarySubcategory } from '~/app/settings/settings';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

interface SettingsControlsProps {
  categoryId: number;
  categoryName: string;
  subcategories: SettingsSubcategory[];
  definitions: Record<string, ModuleDefinition>;
  moduleNoticeIds: Set<string>;
  onVisibleSubcategoryChange: (categoryId: number, subcategoryId: string) => void;
  onEditorOpen: (module: SettingsModule) => void;
}

export default function SettingsControls({
  categoryId,
  categoryName,
  subcategories,
  definitions,
  moduleNoticeIds,
  onVisibleSubcategoryChange,
  onEditorOpen,
}: SettingsControlsProps): React.JSX.Element {
  const contentRef = useSettingsSubcategoryScroll(categoryId, subcategories, onVisibleSubcategoryChange);
  const primarySubcategory =
    subcategories.find((subcategory) => isPrimarySubcategory(categoryName, subcategory.name)) ?? subcategories[0];

  return (
    <div ref={contentRef} className="zenx-settings-subcategories">
      {subcategories.map((subcategory) => (
        <div
          id={getSubcategoryAnchorId(categoryId, subcategory.id)}
          className="zenx-settings-subcategory-content"
          key={subcategory.id}
        >
          {subcategory.id !== primarySubcategory?.id && <h3>{subcategory.name}</h3>}
          <div className="zenx-settings-options">
            {subcategory.modules.map((module) =>
              module.control === 'EDITOR' ? (
                <EditorControl
                  key={module.id}
                  module={module}
                  definitions={definitions}
                  notice={moduleNoticeIds.has(module.id)}
                  onOpen={onEditorOpen}
                />
              ) : (
                <ModuleControl
                  key={module.id}
                  module={module}
                  definitions={definitions}
                  notice={moduleNoticeIds.has(module.id)}
                />
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

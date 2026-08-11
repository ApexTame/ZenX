import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { SettingsModule, SettingsSubcategory } from '~/app/settings/settings';
import { getSubcategoryAnchorId, isPrimarySubcategory } from '~/app/settings/settings';
import ColorPicker from '~/app/settings/components/Inputs/ColorPicker';
import SelectBox from '~/app/settings/components/Inputs/SelectBox';
import Slider from '~/app/settings/components/Inputs/Slider';
import Toggle from '~/app/settings/components/Inputs/Toggle';
import { formatSliderValue } from '~/common/DefineModule';
import type { ModuleDefinition, ModuleDisabledCondition } from '~/common/DefineModule';
import type { ValueModuleDefinition } from '~/common/DefineModule';
import { getModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/database';
import type { StoredSettingValue } from '~/db/database';

interface ControlProps {
  categoryId: number;
  categoryName: string;
  subcategories: SettingsSubcategory[];
  definitions: Record<string, ModuleDefinition>;
  onVisibleSubcategoryChange: (categoryId: number, subcategoryId: string) => void;
  onEditorOpen: (module: SettingsModule) => void;
}

interface ModuleControlProps {
  module: SettingsModule;
  definitions: Record<string, ModuleDefinition>;
}

interface EditorControlProps {
  module: SettingsModule;
  onOpen: (module: SettingsModule) => void;
}

function isValidValue(control: ValueModuleDefinition['control'], value: StoredSettingValue): boolean {
  if (control === 'TOGGLE') return typeof value === 'boolean';
  if (control === 'SLIDER') return typeof value === 'number';
  return typeof value === 'string';
}

function isDisabled(
  condition: ModuleDisabledCondition,
  definitions: Record<string, ModuleDefinition>,
  value?: StoredSettingValue,
): boolean {
  return (value ?? definitions[condition.setting]?.defaultValue) === condition.equals;
}

function ModuleControl({ module, definitions }: ModuleControlProps): React.JSX.Element {
  if (module.control === 'EDITOR') throw new Error('Editor modules use EditorControl.');
  const [value, setValue] = useState<StoredSettingValue>(module.defaultValue);
  const [disabled, setDisabled] = useState(() =>
    module.disabledIf ? isDisabled(module.disabledIf, definitions) : false,
  );

  useEffect(() => {
    let active = true;
    let receivedUpdate = false;
    const unsubscribe = subscribeModuleSetting(module.id, (storedValue) => {
      receivedUpdate = true;
      if (isValidValue(module.control, storedValue)) setValue(storedValue);
    });

    void getModuleSetting(module.id).then((storedValue) => {
      if (active && !receivedUpdate && storedValue !== undefined && isValidValue(module.control, storedValue)) {
        setValue(storedValue);
      }
    });

    return (): void => {
      active = false;
      unsubscribe();
    };
  }, [module.control, module.defaultValue, module.id]);

  useEffect(() => {
    if (!module.disabledIf) return;

    const condition = module.disabledIf;
    let active = true;
    void getModuleSetting(condition.setting).then((storedValue) => {
      if (active) setDisabled(isDisabled(condition, definitions, storedValue));
    });
    const unsubscribe = subscribeModuleSetting(condition.setting, (storedValue) => {
      setDisabled(isDisabled(condition, definitions, storedValue));
    });

    return (): void => {
      active = false;
      unsubscribe();
    };
  }, [definitions, module.disabledIf]);

  const updateValue = (nextValue: StoredSettingValue): void => {
    setValue(nextValue);
    void setModuleSetting(module.id, nextValue);
  };

  const resetValue = (): void => updateValue(module.defaultValue);
  const changed = !Object.is(value, module.defaultValue);

  return (
    <div className="zenx-settings-option">
      <div className="zenx-settings-option-label">
        <div className="zenx-settings-option-title">
          <span className="zenx-settings-option-name">{module.label}</span>
          {changed && (
            <button
              className="zenx-settings-option-reset"
              disabled={disabled}
              aria-label={`Reset ${module.label} to its default value`}
              title="Reset to default"
              onClick={resetValue}
            >
              <X aria-hidden="true" />
            </button>
          )}
        </div>
        <span>{module.hint}</span>
      </div>

      {module.control === 'TOGGLE' && (
        <Toggle value={Boolean(value)} label={module.label} disabled={disabled} onChange={updateValue} />
      )}

      {module.control === 'SLIDER' && (
        <Slider
          value={Number(value)}
          label={module.label}
          min={module.options.min}
          max={module.options.max}
          step={module.options.step}
          disabled={disabled}
          formatValue={(nextValue): string => formatSliderValue(module.options, nextValue)}
          onChange={updateValue}
        />
      )}

      {module.control === 'COLOR' && (
        <ColorPicker
          value={String(value)}
          label={module.label}
          disabled={disabled}
          alpha={module.options?.alpha}
          onChange={updateValue}
        />
      )}

      {module.control === 'SELECT' && (
        <SelectBox
          value={String(value)}
          options={module.options}
          ariaLabel={module.label}
          disabled={disabled}
          onChange={updateValue}
        />
      )}
    </div>
  );
}

function EditorControl({ module, onOpen }: EditorControlProps): React.JSX.Element {
  const editorModule = module.control === 'EDITOR' ? module : null;
  const [hasData, setHasData] = useState(false);

  useEffect(() => {
    if (!editorModule) return;
    let active = true;
    const update = (): void => {
      void editorModule.hasData().then((value) => {
        if (active) setHasData(value);
      });
    };
    update();
    const unsubscribe = editorModule.subscribe(update);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, [editorModule]);

  if (!editorModule) return <></>;
  return (
    <div className="zenx-settings-option">
      <div className="zenx-settings-option-label">
        <div className="zenx-settings-option-title">
          <span className="zenx-settings-option-name">{editorModule.label}</span>
        </div>
        <span>{editorModule.hint}</span>
      </div>
      <button className="zenx-settings-editor-button" onClick={() => onOpen(editorModule)}>
        {hasData ? 'Edit' : 'Add'}
      </button>
    </div>
  );
}

export default function Control({
  categoryId,
  categoryName,
  subcategories,
  definitions,
  onVisibleSubcategoryChange,
  onEditorOpen,
}: ControlProps): React.JSX.Element {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = contentRef.current?.closest<HTMLElement>('.zenx-settings-content');

    if (!scroller) return;

    const updateVisibleSubcategory = (): void => {
      const lastSubcategory = subcategories.at(-1);

      if (
        lastSubcategory &&
        scroller.scrollHeight > scroller.clientHeight &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
      ) {
        onVisibleSubcategoryChange(categoryId, lastSubcategory.id);
        return;
      }

      const scrollerBounds = scroller.getBoundingClientRect();
      let visibleSubcategory = subcategories[0];
      let largestVisibleArea = 0;

      for (const subcategory of subcategories) {
        const element = document.getElementById(getSubcategoryAnchorId(categoryId, subcategory.id));

        if (!element) continue;

        const bounds = element.getBoundingClientRect();
        const visibleArea = Math.max(
          0,
          Math.min(bounds.bottom, scrollerBounds.bottom) - Math.max(bounds.top, scrollerBounds.top + 34),
        );

        if (visibleArea <= largestVisibleArea) continue;
        largestVisibleArea = visibleArea;
        visibleSubcategory = subcategory;
      }

      if (visibleSubcategory) onVisibleSubcategoryChange(categoryId, visibleSubcategory.id);
    };

    updateVisibleSubcategory();
    scroller.addEventListener('scroll', updateVisibleSubcategory, { passive: true });
    return () => scroller.removeEventListener('scroll', updateVisibleSubcategory);
  }, [categoryId, onVisibleSubcategoryChange, subcategories]);

  return (
    <div ref={contentRef} className="zenx-settings-subcategories">
      {subcategories.map((subcategory) => (
        <div
          id={getSubcategoryAnchorId(categoryId, subcategory.id)}
          className="zenx-settings-subcategory-content"
          key={subcategory.id}
        >
          {!isPrimarySubcategory(categoryName, subcategory.name) && <h3>{subcategory.name}</h3>}
          <div className="zenx-settings-options">
            {subcategory.modules.map((module) =>
              module.control === 'EDITOR' ? (
                <EditorControl key={module.id} module={module} onOpen={onEditorOpen} />
              ) : (
                <ModuleControl key={module.id} module={module} definitions={definitions} />
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

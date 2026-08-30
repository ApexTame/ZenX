import { useEffect, useRef, useState } from 'react';
import ResetIcon from '~/assets/Icons/ActionIcons/ResetIcon';
import type { SettingsModule, SettingsSubcategory } from '~/app/settings/settings';
import {
  getSubcategoryActivationLine,
  getSubcategoryAnchorId,
  getModuleAnchorId,
  getVisibleSubcategoryId,
  isPrimarySubcategory,
} from '~/app/settings/settings';
import ColorPicker from '~/app/settings/components/Inputs/ColorPicker/ColorPicker';
import SelectBox from '~/app/settings/components/Inputs/SelectBox';
import Slider from '~/app/settings/components/Inputs/Slider';
import TextInput from '~/app/settings/components/Inputs/TextInput';
import Toggle from '~/app/settings/components/Inputs/Toggle';
import { formatSliderValue } from '~/common/DefineModule';
import type { ModuleDefinition, ModuleDisabledCondition } from '~/common/DefineModule';
import type { ValueModuleDefinition } from '~/common/DefineModule';
import { getModuleSetting, previewModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { StoredSettingValue } from '~/db/moduleSettings';
import { UpdateDot } from '~/app/settings/components/UpdateDot';

interface ControlProps {
  categoryId: number;
  categoryName: string;
  subcategories: SettingsSubcategory[];
  definitions: Record<string, ModuleDefinition>;
  moduleNoticeIds: Set<string>;
  onVisibleSubcategoryChange: (categoryId: number, subcategoryId: string) => void;
  onEditorOpen: (module: SettingsModule) => void;
}

interface ModuleControlProps {
  module: SettingsModule;
  definitions: Record<string, ModuleDefinition>;
  notice: boolean;
}

interface EditorControlProps {
  module: SettingsModule;
  notice: boolean;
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

function ModuleControl({ module, definitions, notice }: ModuleControlProps): React.JSX.Element {
  if (module.control === 'EDITOR') throw new Error('Editor modules use EditorControl.');
  const [value, setValue] = useState<StoredSettingValue>(module.defaultValue);
  const [defaultValue, setDefaultValue] = useState<StoredSettingValue>(module.defaultValue);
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
    if (!module.defaultSetting) return;

    const settingId = module.defaultSetting;
    let active = true;
    const applyDefault = (storedValue: StoredSettingValue): void => {
      if (isValidValue(module.control, storedValue)) setDefaultValue(storedValue);
    };
    const unsubscribe = subscribeModuleSetting(settingId, applyDefault);
    void getModuleSetting(settingId).then((storedValue) => {
      if (active && storedValue !== undefined) applyDefault(storedValue);
    });

    return (): void => {
      active = false;
      unsubscribe();
    };
  }, [module.control, module.defaultSetting]);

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

  const resetValue = (): void => updateValue(defaultValue);
  const changed = !Object.is(value, defaultValue);

  return (
    <div id={getModuleAnchorId(module.id)} className="zenx-settings-option">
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
              <ResetIcon aria-hidden="true" />
            </button>
          )}
          {notice && <UpdateDot />}
        </div>
        <span>{module.description}</span>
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
          onPreview={(nextValue): void => previewModuleSetting(module.id, nextValue)}
          onChange={updateValue}
        />
      )}

      {module.control === 'COLOR' && (
        <ColorPicker
          value={String(value)}
          label={module.label}
          disabled={disabled}
          onPreview={(nextValue): void => previewModuleSetting(module.id, nextValue)}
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

      {module.control === 'TEXT' && (
        <TextInput
          value={String(value)}
          label={module.label}
          placeholder={module.placeholder}
          disabled={disabled}
          onChange={updateValue}
        />
      )}
    </div>
  );
}

function EditorControl({ module, notice, onOpen }: EditorControlProps): React.JSX.Element {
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
    <div id={getModuleAnchorId(editorModule.id)} className="zenx-settings-option">
      <div className="zenx-settings-option-label">
        <div className="zenx-settings-option-title">
          <span className="zenx-settings-option-name">{editorModule.label}</span>
          {notice && <UpdateDot />}
        </div>
        <span>{editorModule.description}</span>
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
  moduleNoticeIds,
  onVisibleSubcategoryChange,
  onEditorOpen,
}: ControlProps): React.JSX.Element {
  const contentRef = useRef<HTMLDivElement>(null);
  const primarySubcategory =
    subcategories.find((subcategory) => isPrimarySubcategory(categoryName, subcategory.name)) ?? subcategories[0];

  useEffect(() => {
    const scroller = contentRef.current?.closest<HTMLElement>('.zenx-settings-content');

    if (!scroller) return;

    const updateVisibleSubcategory = (): void => {
      const atEnd =
        scroller.scrollHeight > scroller.clientHeight &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;

      const scrollerBounds = scroller.getBoundingClientRect();
      const positions = subcategories.flatMap((subcategory) => {
        const element = document.getElementById(getSubcategoryAnchorId(categoryId, subcategory.id));
        return element ? [{ id: subcategory.id, top: element.getBoundingClientRect().top }] : [];
      });
      const activationLine = getSubcategoryActivationLine(
        scrollerBounds.top,
        scroller.clientHeight,
        scroller.scrollTop,
      );
      const visibleId = getVisibleSubcategoryId(positions, activationLine, atEnd);

      if (visibleId) onVisibleSubcategoryChange(categoryId, visibleId);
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
          {subcategory.id !== primarySubcategory?.id && <h3>{subcategory.name}</h3>}
          <div className="zenx-settings-options">
            {subcategory.modules.map((module) =>
              module.control === 'EDITOR' ? (
                <EditorControl
                  key={module.id}
                  module={module}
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

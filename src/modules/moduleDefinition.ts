import type { ComponentType } from 'react';
import type { SettingValue } from '~/common/settings';

export type ModuleCleanup = () => void;

export type ModuleCategoryName = 'Appearance' | 'Chat' | 'Video' | 'Layout';

export type ModuleCategory = [category: ModuleCategoryName, subcategory: string];

export interface ModuleDisabledCondition {
  setting: string;
  equals: SettingValue;
}

export interface SelectOption {
  label: string;
  value: string;
  description: string;
}

export interface SliderOptions {
  min: number;
  max: number;
  step: number;
  unit?: string;
}

export interface ModuleEnableWarning {
  title: string;
  description: string;
  acceptedSetting: string;
}

interface ModuleConfig<Value extends SettingValue> {
  category: ModuleCategory;
  label: string;
  description: string;
  defaultValue: Value;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
  effect?: (value: Value) => ModuleCleanup | void;
}

export interface ToggleModule extends ModuleConfig<boolean> {
  control: 'TOGGLE';
  enableWarning?: ModuleEnableWarning;
}

export interface SliderModule extends ModuleConfig<number> {
  control: 'SLIDER';
  options: SliderOptions;
}

export interface ColorModule extends ModuleConfig<string> {
  control: 'COLOR';
}

export interface SelectModule extends ModuleConfig<string> {
  control: 'SELECT';
  options: SelectOption[];
}

export interface ModuleTextInputProps {
  value: string;
  label: string;
  placeholder?: string;
  disabled: boolean;
  onChange: (value: string) => Promise<void>;
}

export interface TextModule extends ModuleConfig<string> {
  control: 'TEXT';
  input?: ComponentType<ModuleTextInputProps>;
  unit?: string;
  placeholder?: string;
}

export interface ModuleEditorProps {
  onClose: () => void;
}

export interface EditorModule {
  category: ModuleCategory;
  label: string;
  description: string;
  control: 'EDITOR';
  defaultValue: false;
  buttonLabel?: string;
  editor: ComponentType<ModuleEditorProps>;
  hasData?: () => Promise<boolean>;
  subscribe?: (listener: () => void) => ModuleCleanup;
  disabledIf?: ModuleDisabledCondition;
}

export type ValueModuleDefinition = ToggleModule | SliderModule | ColorModule | SelectModule | TextModule;

export type ModuleDefinition = ValueModuleDefinition | EditorModule;

export interface ChatModule {
  id: string;
  Component: ComponentType;
}

export interface ModuleBundle {
  modules: Record<string, ModuleDefinition>;
  chat?: ChatModule[];
}

type SettingInput<Module extends ModuleDefinition> = Omit<Module, 'control' | 'category'> & {
  category?: ModuleCategory;
};

export type ToggleSettingInput = Omit<SettingInput<ToggleModule>, 'defaultValue'> & {
  defaultValue?: boolean;
  start?: () => ModuleCleanup | void;
  children?: Record<string, SettingBlueprint>;
};

export type SliderSettingInput = Omit<SettingInput<SliderModule>, 'options'> & SliderOptions;

export type ColorSettingInput = SettingInput<ColorModule>;

export type SelectSettingInput = SettingInput<SelectModule> & {
  children?: Record<string, SettingBlueprint>;
};

export type TextSettingInput = SettingInput<TextModule>;

export type EditorSettingInput = Omit<SettingInput<EditorModule>, 'defaultValue'>;

export type SettingBlueprint =
  | ({ control: 'TOGGLE' } & ToggleSettingInput)
  | ({ control: 'SLIDER' } & SliderSettingInput)
  | ({ control: 'COLOR' } & ColorSettingInput)
  | ({ control: 'SELECT' } & SelectSettingInput)
  | ({ control: 'TEXT' } & TextSettingInput)
  | ({ control: 'EDITOR' } & EditorSettingInput);

export type ModuleToggleInput = Omit<ToggleSettingInput, 'category'> & {
  control?: never;
  chat?: ComponentType;
};

export function resolveModuleValue(module: ModuleDefinition, value: SettingValue | undefined): SettingValue {
  if (module.control === 'EDITOR') return module.defaultValue;
  if (module.control === 'TOGGLE') return typeof value === 'boolean' ? value : module.defaultValue;
  if (module.control === 'SLIDER') {
    return typeof value === 'number' && Number.isFinite(value) ? value : module.defaultValue;
  }
  return typeof value === 'string' ? value : module.defaultValue;
}

export function toggle(config: ToggleSettingInput): SettingBlueprint {
  return { control: 'TOGGLE', ...config };
}

export function slider(config: SliderSettingInput): SettingBlueprint {
  return { control: 'SLIDER', ...config };
}

export function color(config: ColorSettingInput): SettingBlueprint {
  return { control: 'COLOR', ...config };
}

export function select(config: SelectSettingInput): SettingBlueprint {
  return { control: 'SELECT', ...config };
}

export function text(config: TextSettingInput): SettingBlueprint {
  return { control: 'TEXT', ...config };
}

export function editor(config: EditorSettingInput): SettingBlueprint {
  return { control: 'EDITOR', ...config };
}

function registerSetting(
  target: Record<string, ModuleDefinition>,
  id: string,
  blueprint: SettingBlueprint,
  inheritedCategory?: ModuleCategory,
  parentDisabled?: ModuleDisabledCondition,
): void {
  const category = blueprint.category ?? inheritedCategory;
  if (!category) throw new Error(`Module "${id}" must define a category.`);
  const disabledIf = blueprint.disabledIf ?? parentDisabled;

  if (blueprint.control === 'TOGGLE') {
    const { start, effect, children, defaultValue = false, ...rest } = blueprint;
    const toggleEffect =
      effect ?? (start ? (enabled: boolean): ModuleCleanup | void => (enabled ? start() : undefined) : undefined);
    target[id] = {
      ...rest,
      category,
      defaultValue,
      disabledIf,
      effect: toggleEffect,
    };
    if (children) {
      for (const [childId, childBlueprint] of Object.entries(children)) {
        registerSetting(target, childId, childBlueprint, category, { setting: id, equals: false });
      }
    }
    return;
  }

  if (blueprint.control === 'SELECT') {
    const { children, ...rest } = blueprint;
    target[id] = {
      ...rest,
      category,
      disabledIf,
    };
    if (children) {
      for (const [childId, childBlueprint] of Object.entries(children)) {
        registerSetting(target, childId, childBlueprint, category, { setting: id, equals: blueprint.defaultValue });
      }
    }
    return;
  }

  if (blueprint.control === 'SLIDER') {
    const { min, max, step, unit, ...rest } = blueprint;
    target[id] = {
      ...rest,
      category,
      disabledIf,
      options: { min, max, step, unit },
    };
    return;
  }

  if (blueprint.control === 'EDITOR') {
    target[id] = {
      ...blueprint,
      category,
      defaultValue: false,
      disabledIf,
    };
    return;
  }

  target[id] = {
    ...blueprint,
    category,
    disabledIf,
  };
}

export function defineModule(
  id: string,
  category: ModuleCategory,
  config: SettingBlueprint | ModuleToggleInput,
): ModuleBundle {
  const modules: Record<string, ModuleDefinition> = {};

  if (config.control) {
    registerSetting(modules, id, config, category);
    return { modules };
  }

  const { chat, ...toggleConfig } = config;
  registerSetting(modules, id, toggle(toggleConfig), category);
  return chat ? { modules, chat: [{ id, Component: chat }] } : { modules };
}

export function defineModules(
  categoryOrSettings: ModuleCategory | Record<string, SettingBlueprint>,
  settings?: Record<string, SettingBlueprint>,
): ModuleBundle {
  const inheritedCategory = Array.isArray(categoryOrSettings) ? categoryOrSettings : undefined;
  const entries = Array.isArray(categoryOrSettings) ? (settings ?? {}) : categoryOrSettings;
  const modules: Record<string, ModuleDefinition> = {};

  for (const [id, blueprint] of Object.entries(entries)) {
    registerSetting(modules, id, blueprint, inheritedCategory);
  }

  return { modules };
}

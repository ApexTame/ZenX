import type { ComponentType } from 'react';
import { formatLocaleDecimal } from '~/common/locale';

export type ModuleCleanup = () => void;

export type ModuleCategoryName = 'Appearance' | 'Chat' | 'Video' | 'Layout';

export type ModuleCategory = [category: ModuleCategoryName, subcategory: string];

type ModuleValue = boolean | number | string;

export interface ModuleDisabledCondition {
  setting: string;
  equals: ModuleValue;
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
  note?: string;
  confirmLabel?: string;
  acceptedSetting?: string;
}

interface ModuleConfig<Value extends ModuleValue> {
  category: ModuleCategory;
  label: string;
  description: string;
  defaultValue: Value;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
}

export interface ToggleModule extends ModuleConfig<boolean> {
  control: 'TOGGLE';
  enableWarning?: ModuleEnableWarning;
  effect?: (value: boolean) => ModuleCleanup | void;
}

export interface SliderModule extends ModuleConfig<number> {
  control: 'SLIDER';
  options: SliderOptions;
  effect?: (value: number) => ModuleCleanup | void;
}

export interface ColorModule extends ModuleConfig<string> {
  control: 'COLOR';
  effect?: (value: string) => ModuleCleanup | void;
}

export interface SelectModule extends ModuleConfig<string> {
  control: 'SELECT';
  options: SelectOption[];
  effect?: (value: string) => ModuleCleanup | void;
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
  effect?: (value: string) => ModuleCleanup | void;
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
  placement?: 'start' | 'inline' | 'end';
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

export interface ModuleFile {
  default: ModuleBundle;
}

export interface ToggleSettingInput {
  category?: ModuleCategory;
  label: string;
  description: string;
  defaultValue?: boolean;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
  enableWarning?: ModuleEnableWarning;
  start?: () => ModuleCleanup | void;
  effect?: (value: boolean) => ModuleCleanup | void;
  children?: Record<string, SettingBlueprint>;
}

export interface SliderSettingInput {
  category?: ModuleCategory;
  label: string;
  description: string;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
  effect?: (value: number) => ModuleCleanup | void;
}

export interface ColorSettingInput {
  category?: ModuleCategory;
  label: string;
  description: string;
  defaultValue: string;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
  effect?: (value: string) => ModuleCleanup | void;
}

export interface SelectSettingInput {
  category?: ModuleCategory;
  label: string;
  description: string;
  defaultValue: string;
  options: SelectOption[];
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
  effect?: (value: string) => ModuleCleanup | void;
  children?: Record<string, SettingBlueprint>;
}

export interface TextSettingInput {
  category?: ModuleCategory;
  label: string;
  description: string;
  defaultValue: string;
  placeholder?: string;
  unit?: string;
  input?: ComponentType<ModuleTextInputProps>;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
  effect?: (value: string) => ModuleCleanup | void;
}

export interface EditorSettingInput {
  category?: ModuleCategory;
  label: string;
  description: string;
  placement?: 'start' | 'inline' | 'end';
  buttonLabel?: string;
  editor: ComponentType<ModuleEditorProps>;
  hasData?: () => Promise<boolean>;
  subscribe?: (listener: () => void) => ModuleCleanup;
  disabledIf?: ModuleDisabledCondition;
}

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

export function formatSliderValue(options: SliderOptions, value: number): string {
  const precision = String(options.step).split('.')[1]?.length ?? 0;
  return `${formatLocaleDecimal(value, precision)}${options.unit ?? ''}`;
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
      control: 'TOGGLE',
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
      control: 'SLIDER',
      category,
      disabledIf,
      options: { min, max, step, unit },
    };
    return;
  }

  if (blueprint.control === 'EDITOR') {
    target[id] = {
      ...blueprint,
      control: 'EDITOR',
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

function isSettingBlueprint(value: SettingBlueprint | ModuleToggleInput): value is SettingBlueprint {
  return 'control' in value;
}

export function defineModule(
  id: string,
  category: ModuleCategory,
  config: ModuleToggleInput,
  options?: { chat?: ComponentType },
): ModuleBundle;
export function defineModule(
  id: string,
  category: ModuleCategory,
  config: SettingBlueprint,
  options?: { chat?: ComponentType },
): ModuleBundle;
export function defineModule(
  id: string,
  category: ModuleCategory,
  config: SettingBlueprint | ModuleToggleInput,
  options?: { chat?: ComponentType },
): ModuleBundle {
  const modules: Record<string, ModuleDefinition> = {};
  let chatComponent = options?.chat;

  if (isSettingBlueprint(config)) {
    registerSetting(modules, id, config, category);
  } else {
    const { chat, ...toggleConfig } = config;
    chatComponent ??= chat;
    registerSetting(modules, id, { control: 'TOGGLE', ...toggleConfig }, category);
  }

  return chatComponent ? { modules, chat: [{ id, Component: chatComponent }] } : { modules };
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

import type { ComponentType } from 'react';
import type { ChatFeedItem } from '~/types/events';
import type { ModerationController } from '~/composables/useModeration';

export type ModuleCleanup = () => void;

type ModuleValue = boolean | number | string;

type ModuleCategory = [category: number, subcategory: string];

export interface ModuleDisabledCondition {
  setting: string;
  equals: ModuleValue;
}

export interface SelectOption {
  label: string;
  value: string;
  description: string;
}

export interface ModuleEnableWarning {
  title: string;
  description: string;
  note?: string;
  confirmLabel?: string;
  permissionRequest?: ModulePermissionRequest;
}

export type ModulePermissionRequest = 'ad-blocker';

interface SliderOptions {
  min: number;
  max: number;
  step: number;
  unit?: string;
}

interface ModuleConfig<Value extends ModuleValue> {
  category: ModuleCategory;
  label: string;
  description: string;
  defaultValue: Value;
  defaultSetting?: string;
  disabledIf?: ModuleDisabledCondition;
}

interface ToggleModule extends ModuleConfig<boolean> {
  control: 'TOGGLE';
  enableWarning?: ModuleEnableWarning;
  effect?: (value: boolean) => ModuleCleanup | void;
}

interface SliderModule extends ModuleConfig<number> {
  control: 'SLIDER';
  options: SliderOptions;
  effect?: (value: number) => ModuleCleanup | void;
}

interface ColorModule extends ModuleConfig<string> {
  control: 'COLOR';
  effect?: (value: string) => ModuleCleanup | void;
}

interface SelectModule extends ModuleConfig<string> {
  control: 'SELECT';
  options: SelectOption[];
  effect?: (value: string) => ModuleCleanup | void;
}

interface TextModule extends ModuleConfig<string> {
  control: 'TEXT';
  unit?: string;
  placeholder?: string;
  effect?: (value: string) => ModuleCleanup | void;
}

export interface ModuleEditorProps {
  onClose: () => void;
}

interface EditorModule {
  category: ModuleCategory;
  label: string;
  description: string;
  control: 'EDITOR';
  defaultValue: false;
  placement?: 'start' | 'end';
  editor: ComponentType<ModuleEditorProps>;
  hasData: () => Promise<boolean>;
  subscribe: (listener: () => void) => ModuleCleanup;
}

type ToggleConfig = Omit<ToggleModule, 'control'>;

type SliderConfig = Omit<SliderModule, 'control'>;

type ColorConfig = Omit<ColorModule, 'control'>;

type SelectConfig = Omit<SelectModule, 'control'>;

type TextConfig = Omit<TextModule, 'control'>;

type EditorConfig = Omit<EditorModule, 'control' | 'defaultValue'>;

export type ValueModuleDefinition = ToggleModule | SliderModule | ColorModule | SelectModule | TextModule;

export type ModuleDefinition = ValueModuleDefinition | EditorModule;

export interface ChatModuleProps {
  items: ChatFeedItem[];
  rollingItems: ChatFeedItem[];
  moderation: ModerationController;
  currentUsername: string | null;
  firstLiveMessageId: string | null;
}

export interface ChatModule {
  id: string;
  Component: ComponentType<ChatModuleProps>;
}

export interface ModuleFile {
  Chat?: ComponentType<ChatModuleProps>;
  ModuleId?: string;
  Module?: ModuleDefinition;
  Modules?: Record<string, ModuleDefinition>;
}

export function formatSliderValue(options: SliderOptions, value: number): string {
  const precision = String(options.step).split('.')[1]?.length ?? 0;
  return `${value.toFixed(precision)}${options.unit ?? ''}`;
}

export function DefineModule(control: 'TOGGLE', config: ToggleConfig): ToggleModule;

export function DefineModule(control: 'SLIDER', config: SliderConfig): SliderModule;

export function DefineModule(control: 'COLOR', config: ColorConfig): ColorModule;

export function DefineModule(control: 'SELECT', config: SelectConfig): SelectModule;

export function DefineModule(control: 'TEXT', config: TextConfig): TextModule;

export function DefineModule(control: 'EDITOR', config: EditorConfig): EditorModule;

export function DefineModule(
  control: ModuleDefinition['control'],
  config: ToggleConfig | SliderConfig | ColorConfig | SelectConfig | TextConfig | EditorConfig,
): ModuleDefinition {
  if (control === 'EDITOR') return { control, defaultValue: false, ...config } as EditorModule;
  return { control, ...config } as ModuleDefinition;
}

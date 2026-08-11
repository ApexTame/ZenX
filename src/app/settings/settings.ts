import type { ModuleDefinition } from '~/common/DefineModule';

export type SettingsModule = ModuleDefinition & {
  id: string;
};

export interface SettingsSubcategory {
  id: string;
  name: string;
  modules: SettingsModule[];
}

export interface SettingsCategory {
  id: number;
  name: string;
  subcategories: SettingsSubcategory[];
}

export interface SettingsSelection {
  categoryId: number;
  subcategoryId: string | null;
}

export interface SettingsLocation {
  category: SettingsCategory;
  subcategory: SettingsSubcategory | null;
}

export const Categorys = {
  Home: 1,
  General: 2,
  Chat: 3,
  Video: 4,
};

export function getSubcategoryAnchorId(categoryId: number, subcategoryId: string): string {
  return `zenx-settings-${categoryId}-${subcategoryId}`;
}

function getSubcategoryId(name: string): string {
  return name
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

export function isPrimarySubcategory(categoryName: string, subcategoryName: string): boolean {
  return getSubcategoryId(categoryName) === getSubcategoryId(subcategoryName);
}

function createSubcategories(
  categoryId: number,
  categoryName: string,
  modules: Record<string, ModuleDefinition>,
): SettingsSubcategory[] {
  const subcategories = new Map<string, SettingsSubcategory>();
  const categoryModules = Object.entries(modules)
    .filter(([, module]) => module.path[0] === categoryId)
    .sort(([, first], [, second]) => (first.order ?? 0) - (second.order ?? 0));

  for (const [moduleId, module] of categoryModules) {
    const name = module.path[1];
    const id = getSubcategoryId(name);
    const subcategory = subcategories.get(id) ?? { id, name, modules: [] };
    subcategory.modules.push({ id: moduleId, ...module });
    subcategories.set(id, subcategory);
  }

  return [...subcategories.values()].sort((first, second) => {
    const firstIsPrimary = isPrimarySubcategory(categoryName, first.name);
    const secondIsPrimary = isPrimarySubcategory(categoryName, second.name);

    if (firstIsPrimary === secondIsPrimary) return 0;
    return firstIsPrimary ? -1 : 1;
  });
}

export function createSettingsCategories(modules: Record<string, ModuleDefinition>): SettingsCategory[] {
  return Object.entries(Categorys).map(([name, id]) => ({
    id,
    name,
    subcategories: createSubcategories(id, name, modules),
  }));
}

export function getDefaultSelection(categories: SettingsCategory[]): SettingsSelection {
  const category = categories[0];

  if (!category) throw new Error('Settings must include at least one category.');

  return { categoryId: category.id, subcategoryId: category.subcategories[0]?.id ?? null };
}

export function findSettingsLocation(categories: SettingsCategory[], selection: SettingsSelection): SettingsLocation {
  const category = categories.find((item) => item.id === selection.categoryId) ?? categories[0];

  if (!category) throw new Error('Settings must include at least one category.');

  const subcategory =
    category.subcategories.find((item) => item.id === selection.subcategoryId) ?? category.subcategories[0] ?? null;

  return { category, subcategory };
}

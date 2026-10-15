import type { ModuleDefinition } from '~/modules/moduleDefinition';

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

export interface SettingsSearchResult {
  categoryId: number;
  categoryName: string;
  module: SettingsModule;
  subcategoryId: string;
  subcategoryName: string;
}

interface SettingsLocation {
  category: SettingsCategory;
  subcategory: SettingsSubcategory | null;
}

interface SubcategoryPosition {
  id: string;
  top: number;
}

export const Categorys = {
  Home: 1,
  Appearance: 2,
  Chat: 3,
  Video: 4,
  Layout: 5,
};

const SubcategoryOrder: Partial<Record<number, string[]>> = {
  [Categorys.Appearance]: ['Colors'],
  [Categorys.Chat]: [
    'Experience',
    'Appearance',
    'Cosmetics',
    'Input',
    'Emotes',
    'KICKs',
    'Highlights',
    'Moderation',
    'Performance',
  ],
  [Categorys.Video]: ['Player', 'Stream Quality', 'Audio', 'VODs', 'Clips', 'Raids'],
  [Categorys.Layout]: ['Chat', 'Channel', 'Nav', 'Autoclaim', 'Sidebar', 'Browse', 'Video Player'],
};

function getModulePlacement(module: SettingsModule): number {
  if (module.control !== 'EDITOR' || module.placement === 'inline') return 0;
  return module.placement === 'start' ? -1 : 1;
}

function arrangeSubcategoryModules(modules: SettingsModule[]): SettingsModule[] {
  return [...modules].sort((first, second) => getModulePlacement(first) - getModulePlacement(second));
}

export function getSubcategoryAnchorId(categoryId: number, subcategoryId: string): string {
  return `zenx-settings-${categoryId}-${subcategoryId}`;
}

export function getModuleAnchorId(moduleId: string): string {
  return `zenx-settings-module-${moduleId}`;
}

export function getSettingsSearchResults(categories: SettingsCategory[], query: string): SettingsSearchResult[] {
  const search = query.trim().toLocaleLowerCase();
  if (!search) return [];

  return categories.flatMap((category) =>
    category.subcategories.flatMap((subcategory) =>
      subcategory.modules.flatMap((module) => {
        const matches = [category.name, subcategory.name, module.label, module.description].some((value) =>
          value.toLocaleLowerCase().includes(search),
        );

        return matches
          ? [
              {
                categoryId: category.id,
                categoryName: category.name,
                module,
                subcategoryId: subcategory.id,
                subcategoryName: subcategory.name,
              },
            ]
          : [];
      }),
    ),
  );
}

export function getVisibleSubcategoryId(
  positions: SubcategoryPosition[],
  activationLine: number,
  atEnd: boolean,
): string | null {
  if (!positions.length) return null;
  if (atEnd) return positions.at(-1)?.id ?? null;

  let visibleId = positions[0]?.id ?? null;
  for (const position of positions) {
    if (position.top > activationLine) break;
    visibleId = position.id;
  }
  return visibleId;
}

export function getSubcategoryActivationLine(scrollerTop: number, scrollerHeight: number, scrollTop: number): number {
  if (scrollTop <= 1) return scrollerTop + 34;
  return scrollerTop + Math.max(34, scrollerHeight * 0.4);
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
  const categoryModules = Object.entries(modules).filter(([, module]) => module.category[0] === categoryId);

  for (const [moduleId, module] of categoryModules) {
    const name = module.category[1];
    const id = getSubcategoryId(name);
    const subcategory = subcategories.get(id) ?? { id, name, modules: [] };
    subcategory.modules.push({ id: moduleId, ...module });
    subcategories.set(id, subcategory);
  }

  for (const subcategory of subcategories.values()) {
    subcategory.modules = arrangeSubcategoryModules(subcategory.modules);
  }

  return [...subcategories.values()].sort((first, second) => {
    const firstIsPrimary = isPrimarySubcategory(categoryName, first.name);
    const secondIsPrimary = isPrimarySubcategory(categoryName, second.name);

    if (firstIsPrimary !== secondIsPrimary) return firstIsPrimary ? -1 : 1;

    const order = SubcategoryOrder[categoryId] ?? [];
    const firstIndex = order.indexOf(first.name);
    const secondIndex = order.indexOf(second.name);
    const firstOrder = firstIndex === -1 ? order.length : firstIndex;
    const secondOrder = secondIndex === -1 ? order.length : secondIndex;

    if (firstOrder !== secondOrder) return firstOrder - secondOrder;
    return first.name.localeCompare(second.name);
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

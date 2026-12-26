import { isSettingPreviewActive } from '~/store/settingPreview';

const activeClasses = new Set<string>();
const variables = new Map<string, string>();
const previewTargets = new Map<string, Map<HTMLElement, string>>();
let loadListenerAttached = false;

function hasAppearancePreview(element: HTMLElement): boolean {
  return Array.from(previewTargets.values()).some((targets) => targets.has(element));
}

function previewAppearanceVariable(property: string, value: string): void {
  const targets = previewTargets.get(property) ?? new Map<HTMLElement, string>();
  const elements = document.querySelectorAll<HTMLElement>('zenx-root, zenx-container');

  elements.forEach((element) => {
    if (!targets.has(element)) targets.set(element, element.style.getPropertyValue(property));
    element.classList.add('zenx-appearance-preview');
    element.style.setProperty(property, value);
  });

  previewTargets.set(property, targets);
}

function clearAppearancePreview(property: string): void {
  const targets = previewTargets.get(property);
  if (!targets) return;

  previewTargets.delete(property);
  targets.forEach((previousValue, element) => {
    if (previousValue) element.style.setProperty(property, previousValue);
    else element.style.removeProperty(property);
    if (!hasAppearancePreview(element)) element.classList.remove('zenx-appearance-preview');
  });
}

export function applyRootAppearance(): void {
  const root = document.documentElement;
  activeClasses.forEach((className) => {
    if (!root.classList.contains(className)) root.classList.add(className);
  });
  variables.forEach((value, property) => {
    if (root.style.getPropertyValue(property) !== value) root.style.setProperty(property, value);
  });
}

function applyAppearanceAfterPageLoad(): void {
  if (loadListenerAttached || typeof window === 'undefined' || document.readyState === 'complete') return;
  loadListenerAttached = true;
  window.addEventListener('load', applyRootAppearance, { once: true });
}

export function toggleRootAppearance(className: string, enabled: boolean): void {
  applyAppearanceAfterPageLoad();
  if (enabled) activeClasses.add(className);
  else activeClasses.delete(className);
  document.documentElement.classList.toggle(className, enabled);
}

export function setRootAppearanceVariable(property: string, value: string): void {
  if (isSettingPreviewActive()) {
    if (variables.get(property) === value) clearAppearancePreview(property);
    else previewAppearanceVariable(property, value);
    return;
  }

  clearAppearancePreview(property);
  applyAppearanceAfterPageLoad();
  variables.set(property, value);
  document.documentElement.style.setProperty(property, value);
}

export function removeRootAppearanceVariable(property: string): void {
  clearAppearancePreview(property);
  variables.delete(property);
  document.documentElement.style.removeProperty(property);
}

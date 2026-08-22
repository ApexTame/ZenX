const activeClasses = new Set<string>();
const variables = new Map<string, string>();
let loadListenerAttached = false;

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
  applyAppearanceAfterPageLoad();
  variables.set(property, value);
  document.documentElement.style.setProperty(property, value);
}

export function removeRootAppearanceVariable(property: string): void {
  variables.delete(property);
  document.documentElement.style.removeProperty(property);
}

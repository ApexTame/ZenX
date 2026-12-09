const modifierKeys = new Set(['ctrl', 'alt', 'shift', 'meta']);

const mouseButtons = {
  click: 0,
  'middle-click': 1,
  'right-click': 2,
} as const;

const mouseButtonLabels: Record<string, string> = {
  click: 'Click',
  'middle-click': 'Middle Click',
  'right-click': 'Right Click',
};

export interface ParsedMouseShortcut {
  button: 0 | 1 | 2;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

function getModifierParts(
  event: Pick<MouseEvent | KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): string[] {
  return [event.ctrlKey && 'ctrl', event.altKey && 'alt', event.shiftKey && 'shift', event.metaKey && 'meta'].filter(
    (part): part is string => Boolean(part),
  );
}

export function formatKeyboardShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): string {
  const key = event.key === ' ' ? 'space' : event.key === '+' ? 'plus' : event.key.toLowerCase();
  return [...getModifierParts(event), key].join('+');
}

export function formatMouseShortcut(
  event: Pick<MouseEvent, 'button' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): string | null {
  const buttonName =
    event.button === 0 ? 'click' : event.button === 1 ? 'middle-click' : event.button === 2 ? 'right-click' : null;
  if (!buttonName) return null;
  return [...getModifierParts(event), buttonName].join('+');
}

export function parseMouseShortcut(shortcut: string): ParsedMouseShortcut | null {
  const parts = shortcut.trim().toLowerCase().split('+').filter(Boolean);
  if (parts.length === 0) return null;

  const buttonToken = parts[parts.length - 1];
  if (!buttonToken || !(buttonToken in mouseButtons)) return null;

  const modifiers = parts.slice(0, -1);
  if (modifiers.some((part) => !modifierKeys.has(part))) return null;

  return {
    button: mouseButtons[buttonToken as keyof typeof mouseButtons],
    ctrlKey: modifiers.includes('ctrl'),
    altKey: modifiers.includes('alt'),
    shiftKey: modifiers.includes('shift'),
    metaKey: modifiers.includes('meta'),
  };
}

export function isMouseShortcut(shortcut: string): boolean {
  return parseMouseShortcut(shortcut) !== null;
}

export function matchesMouseShortcut(event: MouseEvent, shortcut: string | ParsedMouseShortcut): boolean {
  const parsed = typeof shortcut === 'string' ? parseMouseShortcut(shortcut) : shortcut;
  if (!parsed) return false;
  return (
    event.button === parsed.button &&
    event.ctrlKey === parsed.ctrlKey &&
    event.altKey === parsed.altKey &&
    event.shiftKey === parsed.shiftKey &&
    event.metaKey === parsed.metaKey
  );
}

export function formatShortcutDisplay(shortcut: string): string {
  return shortcut
    .trim()
    .toLowerCase()
    .split('+')
    .filter(Boolean)
    .map((part) => {
      if (part in mouseButtonLabels) return mouseButtonLabels[part]!;
      return part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1);
    })
    .join(' + ');
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function matchesKeyboardShortcut(event: KeyboardEvent, shortcut: string): boolean {
  if (!shortcut || event.repeat || isEditableKeyboardTarget(event.target)) {
    return false;
  }
  const normalized = shortcut.trim().toLowerCase();
  if (!normalized || isMouseShortcut(normalized)) {
    return false;
  }
  return formatKeyboardShortcut(event) === normalized;
}

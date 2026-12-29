const modifierKeys = new Set(['ctrl', 'alt', 'shift', 'meta']);

const mouseButtons = [
  { button: 0, token: 'click', label: 'Click' },
  { button: 1, token: 'middle-click', label: 'Middle Click' },
  { button: 2, token: 'right-click', label: 'Right Click' },
] as const;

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
  const buttonName = mouseButtons.find(({ button }) => button === event.button)?.token;
  if (!buttonName) return null;
  return [...getModifierParts(event), buttonName].join('+');
}

export function parseMouseShortcut(shortcut: string): ParsedMouseShortcut | null {
  const parts = shortcut.trim().toLowerCase().split('+').filter(Boolean);
  const buttonToken = parts.at(-1);
  const mouse = mouseButtons.find(({ token }) => token === buttonToken);
  if (!mouse) return null;

  const modifiers = parts.slice(0, -1);
  if (modifiers.some((part) => !modifierKeys.has(part))) return null;

  return {
    button: mouse.button,
    ctrlKey: modifiers.includes('ctrl'),
    altKey: modifiers.includes('alt'),
    shiftKey: modifiers.includes('shift'),
    metaKey: modifiers.includes('meta'),
  };
}

export function matchesMouseShortcut(event: MouseEvent, parsed: ParsedMouseShortcut): boolean {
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
      const mouse = mouseButtons.find(({ token }) => token === part);
      if (mouse) return mouse.label;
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
  if (!normalized || parseMouseShortcut(normalized)) {
    return false;
  }
  return formatKeyboardShortcut(event) === normalized;
}

import { normalizeHexColor } from '~/common/color';

export const DefaultKickBackgroundColor = '#090B0F';
export const DefaultKickSubUiColor = '#23272B';

const backgroundVariables = [
  '--background-color',
  '--color-surface-bg-lowest',
  '--color-kick-asphaltBlack-950',
  '--edge-color-surface-bg-lowest',
  '--edge-gradient-lowest-solid',
  '--edge-color-kick-asphaltBlack-950',
];
const subUiVariables = [
  '--color-surface-bg-default',
  '--color-surface-bg-highest',
  '--color-surface-bg-overlay',
  '--color-surface-bg-overlay-highest',
  '--color-kick-asphaltBlack-900',
  '--color-kick-asphaltBlack-850',
  '--edge-color-surface-bg-default',
  '--edge-color-surface-bg-highest',
  '--edge-color-surface-bg-overlay',
  '--edge-color-surface-bg-overlay-highest',
  '--edge-gradient-default-solid',
  '--edge-gradient-highest-solid',
  '--edge-color-kick-asphaltBlack-900',
  '--edge-color-kick-asphaltBlack-850',
];

interface KickSurfaceStyle {
  style: HTMLStyleElement;
  color: string;
}

const backgroundStyles = new WeakMap<Document, KickSurfaceStyle>();
const subUiStyles = new WeakMap<Document, KickSurfaceStyle>();

function applyKickSurfaceColor(
  pageDocument: Document,
  value: string,
  fallback: string,
  variables: string[],
  styles: WeakMap<Document, KickSurfaceStyle>,
): () => void {
  const color = normalizeHexColor(value) ?? fallback;
  // Previews can replace the style without replacing the module's cleanup.
  const stop = (): void => {
    const active = styles.get(pageDocument);
    styles.delete(pageDocument);
    active?.style.remove();
  };
  if (color === fallback) {
    stop();
    return stop;
  }

  const active = styles.get(pageDocument);
  if (active?.color === color) return stop;

  const style = active?.style ?? pageDocument.createElement('style');
  if (!active) style.setAttribute('data-zenx-style', 'kick-surface');
  const declarations = variables.map((name) => `${name}:${color}!important`).join(';');
  style.textContent = `:root{${declarations}}`;
  if (!style.isConnected) (pageDocument.head ?? pageDocument.documentElement).append(style);
  styles.set(pageDocument, { style, color });
  return stop;
}

export function applyKickBackgroundColor(pageDocument: Document, value: string): () => void {
  return applyKickSurfaceColor(pageDocument, value, DefaultKickBackgroundColor, backgroundVariables, backgroundStyles);
}

export function applyKickSubUiColor(pageDocument: Document, value: string): () => void {
  return applyKickSurfaceColor(pageDocument, value, DefaultKickSubUiColor, subUiVariables, subUiStyles);
}

import { normalizeHexColor } from '~/common/color';

export const DefaultKickBackgroundColor = '#090B0F';
export const DefaultKickSubUiColor = '#23272B';

const backgroundVariables = [
  '--background-color',
  '--edge-color-surface-bg-lowest',
  '--edge-gradient-lowest-solid',
  '--edge-color-kick-asphaltBlack-950',
  '--color-kick-asphaltBlack-950',
];
const subUiVariables = [
  '--edge-color-surface-bg-default',
  '--edge-color-surface-bg-highest',
  '--edge-color-surface-bg-overlay',
  '--edge-color-surface-bg-overlay-highest',
  '--edge-gradient-default-solid',
  '--edge-gradient-highest-solid',
  '--edge-color-kick-asphaltBlack-900',
  '--edge-color-kick-asphaltBlack-850',
  '--color-kick-asphaltBlack-900',
  '--color-kick-asphaltBlack-850',
];

interface KickSurfaceController {
  update: (color: string) => void;
  stop: () => void;
}

const backgroundControllers = new WeakMap<Document, KickSurfaceController>();
const subUiControllers = new WeakMap<Document, KickSurfaceController>();

function normalizeSurfaceColor(value: unknown, fallback: string): string {
  return typeof value === 'string' ? (normalizeHexColor(value) ?? fallback) : fallback;
}

export function normalizeKickBackgroundColor(value: unknown): string {
  return normalizeSurfaceColor(value, DefaultKickBackgroundColor);
}

export function normalizeKickSubUiColor(value: unknown): string {
  return normalizeSurfaceColor(value, DefaultKickSubUiColor);
}

function applyKickSurfaceColor(
  pageDocument: Document,
  value: string,
  fallback: string,
  variables: string[],
  controllers: WeakMap<Document, KickSurfaceController>,
): () => void {
  const activeController = controllers.get(pageDocument);
  if (activeController) {
    activeController.update(value);
    return activeController.stop;
  }

  const style = pageDocument.createElement('style');
  let color = normalizeSurfaceColor(value, fallback);
  let stopped = false;

  const render = (): void => {
    const declarations = variables.map((name) => `${name}:${color}!important`).join(';');
    style.textContent = `:root{${declarations}}`;
    if (!style.isConnected) (pageDocument.head ?? pageDocument.documentElement).append(style);
  };
  const controller: KickSurfaceController = {
    update: (nextColor): void => {
      if (stopped) return;
      const normalizedColor = normalizeSurfaceColor(nextColor, fallback);
      if (normalizedColor === color) return;
      color = normalizedColor;
      render();
    },
    stop: (): void => {
      if (stopped) return;
      stopped = true;
      if (controllers.get(pageDocument) === controller) controllers.delete(pageDocument);
      style.remove();
    },
  };

  render();
  controllers.set(pageDocument, controller);
  return controller.stop;
}

export function applyKickBackgroundColor(pageDocument: Document, value: string): () => void {
  return applyKickSurfaceColor(
    pageDocument,
    value,
    DefaultKickBackgroundColor,
    backgroundVariables,
    backgroundControllers,
  );
}

export function applyKickSubUiColor(pageDocument: Document, value: string): () => void {
  return applyKickSurfaceColor(pageDocument, value, DefaultKickSubUiColor, subUiVariables, subUiControllers);
}

import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';

type VisibilityProperty = 'hidden' | 'visibilityState';

function restoreProperty(
  documentTarget: Document,
  property: VisibilityProperty,
  descriptor?: PropertyDescriptor,
): void {
  if (descriptor) Object.defineProperty(documentTarget, property, descriptor);
  else Reflect.deleteProperty(documentTarget, property);
}

export function keepDocumentVisible(documentTarget: Document, windowTarget: Window): () => void {
  const hiddenDescriptor = Object.getOwnPropertyDescriptor(documentTarget, 'hidden');
  const visibilityDescriptor = Object.getOwnPropertyDescriptor(documentTarget, 'visibilityState');
  let sendingUpdate = false;

  const blockVisibilityChange = (event: Event): void => {
    if (sendingUpdate) return;
    event.stopImmediatePropagation();
    event.stopPropagation();
  };

  Object.defineProperties(documentTarget, {
    hidden: { configurable: true, get: (): false => false },
    visibilityState: { configurable: true, get: (): 'visible' => 'visible' },
  });
  windowTarget.addEventListener('visibilitychange', blockVisibilityChange, true);
  documentTarget.addEventListener('visibilitychange', blockVisibilityChange, true);

  sendingUpdate = true;
  documentTarget.dispatchEvent(new Event('visibilitychange'));
  sendingUpdate = false;

  return (): void => {
    windowTarget.removeEventListener('visibilitychange', blockVisibilityChange, true);
    documentTarget.removeEventListener('visibilitychange', blockVisibilityChange, true);
    restoreProperty(documentTarget, 'hidden', hiddenDescriptor);
    restoreProperty(documentTarget, 'visibilityState', visibilityDescriptor);
    documentTarget.dispatchEvent(new Event('visibilitychange'));
  };
}

export const ModuleId = 'prevent-auto-quality-drop';

export const Module = DefineModule('TOGGLE', {
  path: [Categorys.Video, 'Video'],
  label: 'Prevent Auto Quality Drop',
  hint: 'Keep stream quality from dropping when Kick is in the background.',
  defaultValue: false,
  effect: (): (() => void) => keepDocumentVisible(document, window),
});

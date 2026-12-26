import { mountComponent } from '~/modules/mountComponent';
import { watchReactHost, findFiberParent } from '~/composables/UseReactHook';
import KickAccentLogo from '~/modules/appearance/kick-accent-color/components/KickAccentLogo';

const activeMounts = new WeakMap<Document, () => void>();

export function mountKickAccentLogo(pageDocument: Document, enabled: boolean): () => void {
  // The runner keeps the original cleanup across previews, even if a preview mounted the logo.
  const stop = (): void => {
    const unwatch = activeMounts.get(pageDocument);
    activeMounts.delete(pageDocument);
    unwatch?.();
  };
  if (!enabled) stop();
  if (!enabled || activeMounts.has(pageDocument)) return stop;

  const unwatch = watchReactHost(
    (props, fiber) =>
      props.src === 'https://static.kick.com/kick-logo.svg' &&
      Boolean(findFiberParent(fiber, (parent) => parent.type === 'nav')),
    (image) => {
      if (!image.parentElement) return (): void => undefined;
      const display = image.style.getPropertyValue('display');
      const priority = image.style.getPropertyPriority('display');
      image.style.setProperty('display', 'none', 'important');
      const component = mountComponent(image.parentElement, <KickAccentLogo />, image);
      return (): void => {
        component.unmount();
        if (display) image.style.setProperty('display', display, priority);
        else image.style.removeProperty('display');
      };
    },
    { document: pageDocument, tag: 'img' },
  );

  activeMounts.set(pageDocument, unwatch);
  return stop;
}

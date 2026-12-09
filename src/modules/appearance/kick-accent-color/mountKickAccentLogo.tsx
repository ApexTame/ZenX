import { mountComponent } from '~/modules/mountComponent';
import { watchReactHost, findFiberParent } from '~/composables/UseReactHook';
import KickAccentLogo from '~/modules/appearance/kick-accent-color/components/KickAccentLogo';

const activeMounts = new WeakMap<Document, () => void>();

export function mountKickAccentLogo(pageDocument: Document): () => void {
  const activeMount = activeMounts.get(pageDocument);
  if (activeMount) return activeMount;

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

  const stop = (): void => {
    if (activeMounts.get(pageDocument) !== stop) return;
    activeMounts.delete(pageDocument);
    unwatch();
  };
  activeMounts.set(pageDocument, stop);
  return stop;
}

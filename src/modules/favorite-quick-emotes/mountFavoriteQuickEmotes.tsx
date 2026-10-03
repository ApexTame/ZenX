import { mountComponent } from '~/modules/mountComponent';
import { watchReactHost, findFiberParent, getReactHost } from '~/composables/UseReactHook';
import { FavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/components/FavoriteQuickEmotes';

export function mountFavoriteQuickEmotes(): () => void {
  return watchReactHost(
    (props) => props.id === 'chat-input-wrapper',
    (_input, fiber) => {
      const footer = findFiberParent<Record<string, unknown>>(
        fiber,
        (parent) => parent.memoizedProps?.id === 'chatroom-footer',
      );
      if (!footer) return (): void => undefined;
      let child = fiber;
      while (child.return && child.return !== footer) child = child.return;
      const host = getReactHost(child);
      if (!host) return (): void => undefined;
      let inputArea = fiber.stateNode instanceof HTMLElement ? fiber.stateNode : null;
      while (inputArea?.parentElement && inputArea.parentElement !== host) inputArea = inputArea.parentElement;
      if (!inputArea || inputArea.parentElement !== host) return (): void => undefined;
      host.classList.add('zenx-favorite-quick-emotes-host');
      const component = mountComponent(host, <FavoriteQuickEmotes />, inputArea);
      return (): void => {
        component.unmount();
        host.classList.remove('zenx-favorite-quick-emotes-host');
      };
    },
  );
}

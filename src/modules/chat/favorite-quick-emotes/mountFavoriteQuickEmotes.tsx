import { mountComponent } from '~/modules/mountComponent';
import { findFiberParent, getReactFiber, getReactHost, watchReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { watchChatInputs } from '~/common/chat/chatHost';
import { FavoriteQuickEmotes } from '~/modules/chat/favorite-quick-emotes/components/FavoriteQuickEmotes';

export function mountFavoriteQuickEmotes(): () => void {
  return watchChatInputs(({ input, channelSlug }) => {
    const fiber = findFiberParent<Record<string, unknown>>(
      getReactFiber(input),
      (parent) => parent.memoizedProps?.id === 'chat-input-wrapper',
    );
    if (!fiber) return (): void => undefined;
    const footer = findFiberParent<Record<string, unknown>>(
      fiber,
      (parent) => parent.memoizedProps?.id === 'chatroom-footer',
    );
    if (!footer) return (): void => undefined;
    let child: ReactFiber = fiber;
    while (child.return && child.return !== footer) child = child.return;
    const host = getReactHost(child);
    if (!host) return (): void => undefined;
    let inputArea = fiber.stateNode instanceof HTMLElement ? fiber.stateNode : null;
    while (inputArea?.parentElement && inputArea.parentElement !== host) inputArea = inputArea.parentElement;
    if (!inputArea || inputArea.parentElement !== host) return (): void => undefined;
    const component = mountComponent(host, <FavoriteQuickEmotes channelSlug={channelSlug} />, inputArea);
    const stopQuickEmotes = watchReactHost(
      (props, child) =>
        props.id === 'quick-emotes-holder' && child.stateNode instanceof HTMLElement && host.contains(child.stateNode),
      (holder) => {
        const target = holder.parentElement?.parentElement === host ? holder.parentElement : holder;
        const display = target.style.getPropertyValue('display');
        const priority = target.style.getPropertyPriority('display');
        target.style.setProperty('display', 'none', 'important');
        return (): void => {
          if (target.style.getPropertyValue('display') !== 'none') return;
          if (display) target.style.setProperty('display', display, priority);
          else target.style.removeProperty('display');
        };
      },
      { id: 'quick-emotes-holder' },
    );
    return (): void => {
      stopQuickEmotes();
      component.unmount();
    };
  });
}

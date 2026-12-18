/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { UpdateDot } from '~/app/settings/components/UpdateDot';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import { findFiberParent, getReactHost, watchReactHost } from '~/composables/UseReactHook';
import { ComponentPortal, mountComponent } from '~/modules/mountComponent';
import { openSettings } from '~/store/settings';
import { Tooltip } from '~/UI/Tooltip';

function SettingsButton({ popout = false }: { popout?: boolean }): React.JSX.Element {
  const updates = useUpdateNotices();

  return (
    <Tooltip content="ZenX" placement="bottom">
      <button
        type="button"
        className="zenx-options-button"
        data-popout={popout || undefined}
        onClick={openSettings}
        aria-label={updates.hasUnread ? 'Open ZenX settings, new updates available' : 'Open ZenX settings'}
      >
        <ZenXIcon />
        {updates.hasUnread && <UpdateDot />}
      </button>
    </Tooltip>
  );
}

function hasReactFiber(element: Element): boolean {
  return Object.keys(element).some((key) => key.startsWith('__reactFiber$'));
}

function findDirectChild(container: HTMLElement, target: HTMLElement): Element | null {
  let current: HTMLElement | null = target;
  while (current && current.parentElement !== container) {
    current = current.parentElement;
  }
  return current && current !== container ? current : null;
}

function resolveBeforeNode(container: HTMLElement, anchor: HTMLElement, popout: boolean): Node | null {
  if (popout) return null;

  const anchorChild = findDirectChild(container, anchor);
  if (!anchorChild) return container.firstChild;

  if (anchor.dataset.testid === 'kicks-top-nav') {
    let candidate = anchorChild.previousElementSibling;
    while (candidate?.classList.contains('zenx-options-button')) {
      candidate = candidate.previousElementSibling;
    }
    if (candidate && hasReactFiber(candidate) && !candidate.querySelector('input, form')) {
      return candidate;
    }
  }

  return anchorChild;
}

function AnchoredSettingsButton({
  container,
  anchor,
  popout,
}: {
  container: HTMLElement;
  anchor: HTMLElement;
  popout: boolean;
}): React.JSX.Element {
  const [before, setBefore] = useState<Node | null>(() => resolveBeforeNode(container, anchor, popout));

  useEffect(() => {
    if (popout || anchor.dataset.testid !== 'kicks-top-nav') return;

    const update = (): void => {
      const next = resolveBeforeNode(container, anchor, popout);
      setBefore((current) => (current === next ? current : next));
    };

    update();
    const observer = new MutationObserver(update);
    observer.observe(container, { childList: true });
    return (): void => observer.disconnect();
  }, [anchor, container, popout]);

  return (
    <ComponentPortal target={container} before={before}>
      <SettingsButton popout={popout} />
    </ComponentPortal>
  );
}

export function mountSettingsButton(): () => void {
  const mountAnchor = (
    anchor: HTMLElement,
    fiber: Parameters<Parameters<typeof watchReactHost>[1]>[1],
  ): (() => void) => {
    const navigation = findFiberParent(fiber, (parent) => parent.type === 'header' || parent.type === 'nav', 100);
    const navigationHost = navigation && getReactHost(navigation);
    let actions: HTMLElement | null;
    if (navigationHost && navigationHost.contains(anchor)) {
      const directChild = findDirectChild(navigationHost, anchor);
      actions = directChild instanceof HTMLElement ? directChild : navigationHost;
    } else if (anchor.id === 'chatroom-messages') {
      actions =
        anchor.closest('#channel-chatroom')?.querySelector<HTMLElement>('[data-header="true"]') ??
        (anchor.parentElement?.parentElement?.previousElementSibling as HTMLElement | null);
    } else {
      return (): void => undefined;
    }
    if (!actions) return (): void => undefined;
    const popout = anchor.id === 'chatroom-messages' && window.location.pathname.startsWith('/popout/');
    return mountComponent(null, <AnchoredSettingsButton container={actions} anchor={anchor} popout={popout} />).unmount;
  };

  const stopNav = watchReactHost(
    (props) => props['data-testid'] === 'kicks-top-nav' || props['data-testid'] === 'login',
    mountAnchor,
    { testId: ['kicks-top-nav', 'login'] },
  );

  if (window.location.hostname === 'dashboard.kick.com') {
    const stopDashboard = watchReactHost((props) => props.href === 'https://live.kick.com', mountAnchor, { tag: 'a' });
    return (): void => {
      stopDashboard();
      stopNav();
    };
  }

  const stopPopout = watchReactHost(
    (props) => props.id === 'chatroom-messages' && window.location.pathname.includes('/popout/'),
    mountAnchor,
    { id: 'chatroom-messages', enabled: () => window.location.pathname.includes('/popout/') },
  );
  return (): void => {
    stopPopout();
    stopNav();
  };
}

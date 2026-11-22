/* eslint-disable react-refresh/only-export-components */
import { mountComponent } from '~/modules/mountComponent';
import { watchReactHost, findFiberParent, getReactHost } from '~/composables/UseReactHook';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { Tooltip } from '~/UI/Tooltip';
import { UpdateDot } from '~/app/settings/components/UpdateDot';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import { openSettings } from '~/store/settings';

function SettingsButton({ order }: { order?: number }): React.JSX.Element {
  const updates = useUpdateNotices();

  return (
    <Tooltip content="ZenX" placement="bottom">
      <button
        className="zenx-settings-button"
        style={order === undefined ? undefined : { order }}
        onClick={openSettings}
        aria-label={updates.hasUnread ? 'Open ZenX settings, new updates available' : 'Open ZenX settings'}
      >
        <ZenXIcon />
        {updates.hasUnread && <UpdateDot />}
      </button>
    </Tooltip>
  );
}

export function mountSettingsButton(): () => void {
  return watchReactHost(
    (props) =>
      props['data-testid'] === 'kicks-top-nav' ||
      props['data-testid'] === 'login' ||
      (window.location.hostname === 'dashboard.kick.com' && props.href === 'https://live.kick.com') ||
      (window.location.pathname.includes('/popout/') && props.id === 'chatroom-messages'),
    (anchor, fiber) => {
      const navigation = findFiberParent(fiber, (parent) => parent.type === 'nav', 100);
      let actions: HTMLElement | null;
      if (navigation) {
        let child = fiber;
        while (child.return && child.return !== navigation) child = child.return;
        actions = getReactHost(child);
      } else if (anchor.dataset.testid === 'login') return (): void => undefined;
      else actions = anchor.parentElement?.parentElement?.previousElementSibling as HTMLElement | null;
      if (!actions) return (): void => undefined;
      const popout = anchor.id === 'chatroom-messages' && window.location.pathname.startsWith('/popout/');
      return mountComponent(
        actions,
        <SettingsButton order={popout ? -1 : undefined} />,
        popout ? null : actions.firstChild,
      ).unmount;
    },
  );
}

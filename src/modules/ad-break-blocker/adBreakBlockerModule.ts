import { Categorys } from '~/app/settings/settings';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getAdBlockerController } from '~/modules/ad-blocker/adBlockerPlayback';
import { AdBlockerWarning } from '~/modules/ad-blocker/adBlockerPermissions';
import { DefineModule } from '~/modules/moduleDefinition';

interface LivePlayerProps {
  type: string;
  slug: string;
  categoryId: number;
}

const slotsCategoryId = 28;

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'AdBlocker'],
  label: 'AdBreak Blocker',
  description: 'Blocks scheduled ad breaks on live Slots & Casino streams.',
  defaultValue: false,
  enableWarning: {
    title: 'Experimental Ad Break Blocker',
    description: AdBlockerWarning.description,
    note: 'Only affects live Slots & Casino streams.',
    confirmLabel: 'Enable',
  },
  effect: (enabled) => {
    const controller = getAdBlockerController(window);
    if (!enabled) {
      controller.setAdBreakEnabled(false);
      return;
    }
    return watchReactComponents<LivePlayerProps, string>({
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        const route = getKickRoute(window.location.pathname);
        if (
          typeof fiber.type !== 'function' ||
          route.kind !== 'channel' ||
          props?.type !== 'livestream' ||
          props.slug !== route.channelSlug ||
          props.categoryId !== slotsCategoryId
        )
          return null;
        return { key: props.slug, data: props.slug };
      },
      hook: () => {
        controller.setAdBreakEnabled(true);
        return (): void => controller.setAdBreakEnabled(false);
      },
    });
  },
});

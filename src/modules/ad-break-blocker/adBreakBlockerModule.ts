import { Categorys } from '~/app/settings/settings';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getAdBlockerController } from '~/modules/ad-blocker/adBlocker';
import { AdBlockerEnableWarning } from '~/modules/ad-blocker/adBlockerConfig';
import { DefineModule } from '~/modules/moduleDefinition';

interface LivePlayerProps {
  type: string;
  slug: string;
  categoryId: number;
}

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'AdBlocker'],
  label: 'AdBreak Blocker',
  description: 'Blocks scheduled ad breaks on live Slots & Casino streams.',
  defaultValue: false,
  enableWarning: AdBlockerEnableWarning,
  effect: (enabled) => {
    const controller = getAdBlockerController(window);
    controller.setAdBreakEnabled(false);
    if (!enabled) return;
    const players = new Set<object>();
    const stop = watchReactComponents<LivePlayerProps, string>({
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        if (typeof fiber.type !== 'function' || props?.type !== 'livestream' || props.categoryId !== 28) return null;
        const route = getKickRoute(window.location.pathname);
        return route.kind === 'channel' && route.channelSlug === props.slug
          ? { key: props.slug, data: props.slug }
          : null;
      },
      hook: () => {
        const owner = {};
        players.add(owner);
        controller.setAdBreakEnabled(true);
        return (): void => {
          players.delete(owner);
          controller.setAdBreakEnabled(players.size > 0);
        };
      },
    });
    return (): void => {
      stop();
      players.clear();
      controller.setAdBreakEnabled(false);
    };
  },
});

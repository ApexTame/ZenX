import { Categorys } from '~/app/settings/settings';
import { watchReactHost } from '~/composables/UseReactHook';
import { DefineModule } from '~/modules/moduleDefinition';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Player'],
  label: 'Skip 18+ Warning',
  description: 'Automatically dismisses the mature-content warning.',
  defaultValue: false,
  effect: (enabled) => {
    if (!enabled) return;
    return watchReactHost(
      (props, fiber) => fiber.type === 'button' && props['data-testid'] === 'mature' && props.disabled !== true,
      (button) => {
        button.click();
        return (): void => undefined;
      },
    );
  },
});

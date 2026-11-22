import { watchReactHost } from '~/composables/UseReactHook';
import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('skip-mature-warning', ['Video', 'Player'], {
  label: 'Skip 18+ Warning',
  description: 'Automatically dismisses the mature-content warning.',
  start: () =>
    watchReactHost(
      (props, fiber) => fiber.type === 'button' && props['data-testid'] === 'mature' && props.disabled !== true,
      (button) => {
        button.click();
        return (): void => undefined;
      },
    ),
});

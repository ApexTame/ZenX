import { StrictMode } from 'react';
import { SiteApp } from '~/app/site/SiteApp';
import { watchReactComponents } from '~/composables/UseReactHook';
import { interceptKickAuthorization } from '~/lib/Kick/request';
import { mountComponent } from '~/modules/mountComponent';
import { interceptVodPlayback } from '~/store/vodPlayback';

export function mountSite(): () => void {
  interceptVodPlayback();
  interceptKickAuthorization();

  return watchReactComponents({
    identify: (fiber) =>
      fiber.tag === 3 &&
      fiber.child &&
      fiber.memoizedState &&
      Reflect.get(fiber.memoizedState, 'isDehydrated') === false
        ? { key: 'hydrated', data: undefined }
        : null,
    hook: () => {
      const app = mountComponent(
        null,
        <StrictMode>
          <SiteApp />
        </StrictMode>,
      );
      return app.unmount;
    },
  });
}

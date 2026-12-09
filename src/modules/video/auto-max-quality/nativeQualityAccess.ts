import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

interface QualityAccess {
  minQualityHeight: number;
  isTrialActive: boolean;
  startTrial: () => void;
  dismissPrompt: () => void;
}

function isQualityAccess(value: unknown): value is QualityAccess {
  const access = asRecord(value);
  return (
    typeof access?.minQualityHeight === 'number' &&
    typeof access.isTrialActive === 'boolean' &&
    typeof access.startTrial === 'function' &&
    typeof access.dismissPrompt === 'function'
  );
}

export function allowNativeMaxQuality(pageDocument: Document): () => void {
  return watchReactComponents<Record<string, unknown>, { owner: ReactFiber; access: QualityAccess }>({
    document: pageDocument,
    filter: 'provider',
    identify: (fiber) => {
      if (fiber.tag !== 10 || typeof fiber.return?.type !== 'function') return null;
      const access = fiber.memoizedProps?.value;
      return isQualityAccess(access)
        ? { key: pageDocument.location.pathname, data: { owner: fiber.return, access } }
        : null;
    },
    hook: (_fiber, { owner, access }) => {
      let active = true;
      const limits = new Map<QualityAccess, number>();
      const unlock = (value: QualityAccess): void => {
        if (!limits.has(value)) limits.set(value, value.minQualityHeight);
        // The stream already exposes HD. Stop native controls from resetting it when they appear.
        value.minQualityHeight = Infinity;
      };
      unlock(access);
      const restoreRenderer = patchReactRenderer(owner, (original) => {
        return function zenxQualityAccess(this: unknown, props): unknown {
          const element = original.call(this, props);
          const value = asRecord(asRecord(element)?.props)?.value;
          if (active && isQualityAccess(value)) unlock(value);
          return element;
        };
      });
      return (): void => {
        active = false;
        restoreRenderer();
        for (const [value, limit] of limits) {
          if (value.minQualityHeight === Infinity) value.minQualityHeight = limit;
        }
        limits.clear();
      };
    },
  });
}

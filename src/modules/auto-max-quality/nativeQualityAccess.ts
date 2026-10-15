import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';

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
  return watchReactComponents<Record<string, unknown>, QualityAccess>({
    document: pageDocument,
    identify: (fiber) => {
      const access = asRecord(fiber.child?.memoizedProps)?.value;
      return typeof fiber.type === 'function' && fiber.child?.tag === 10 && isQualityAccess(access)
        ? { key: pageDocument.location.pathname, data: access }
        : null;
    },
    hook: (fiber, access) => {
      let active = true;
      const limits = new Map<QualityAccess, number>();
      const unlock = (value: QualityAccess): void => {
        if (!limits.has(value)) limits.set(value, value.minQualityHeight);
        // The stream already exposes HD. Stop native controls from resetting it when they appear.
        value.minQualityHeight = Infinity;
      };
      unlock(access);
      const restoreRenderer = patchReactRenderer(fiber, (original) => {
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

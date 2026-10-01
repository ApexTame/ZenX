import type {
  KickMessageListProps,
  KickRenderFunction,
  KickVodChatProps,
  KickVodRenderFunction,
} from '~/common/chat/kickChatTree';
import type { ReactFiber } from '~/composables/UseReactHook';

interface ForwardRefType {
  render: KickRenderFunction;
}

export interface KickChatPatchRegistry {
  patchMessages: (
    fiber: ReactFiber<KickMessageListProps>,
    wrap: (original: KickRenderFunction) => KickRenderFunction,
  ) => boolean;
  patchVod: (
    fiber: ReactFiber<KickVodChatProps>,
    wrap: (original: KickVodRenderFunction) => KickVodRenderFunction,
  ) => void;
  restore: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isForwardRefType(value: unknown): value is ForwardRefType {
  return isRecord(value) && typeof value.render === 'function';
}

export function createKickChatPatchRegistry(): KickChatPatchRegistry {
  const patched = new WeakSet<object>();
  const restorations = new Set<() => void>();

  const patchFiber = (fiber: ReactFiber, original: unknown, wrapped: unknown): void => {
    if (patched.has(fiber)) return;
    fiber.type = wrapped;
    patched.add(fiber);
    restorations.add((): void => {
      if (fiber.type === wrapped) fiber.type = original;
    });
  };

  return {
    patchMessages: (fiber, wrap): boolean => {
      if (patched.has(fiber)) return true;
      if (isForwardRefType(fiber.type)) {
        const original = fiber.type;
        const wrapped = { ...original, render: wrap(original.render) };
        patchFiber(fiber, original, wrapped);
        if (fiber.alternate) patchFiber(fiber.alternate, original, wrapped);
        return true;
      }

      if (typeof fiber.type !== 'function') return false;
      const original = fiber.type as KickRenderFunction;
      const wrapped = wrap(original);
      patchFiber(fiber, original, wrapped);
      if (fiber.alternate) patchFiber(fiber.alternate, original, wrapped);
      return true;
    },
    patchVod: (fiber, wrap): void => {
      if (patched.has(fiber) || typeof fiber.type !== 'function') return;
      const original = fiber.type as KickVodRenderFunction;
      const wrapped = wrap(original);
      patchFiber(fiber, original, wrapped);
      if (fiber.alternate) patchFiber(fiber.alternate, original, wrapped);
    },
    restore: (): void => {
      restorations.forEach((restorePatch) => restorePatch());
      restorations.clear();
    },
  };
}

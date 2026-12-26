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
    fiber: ReactFiber<KickVodChatProps> | null,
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

interface ChatPatch {
  fiber: ReactFiber;
  alternate: ReactFiber | null;
  original: unknown;
  wrapped: unknown;
}

function restorePatch(patch: ChatPatch | null): void {
  if (!patch) return;
  const { fiber, alternate, original, wrapped } = patch;
  if (fiber.type === wrapped) fiber.type = original;
  if (alternate && alternate.type === wrapped) alternate.type = original;
  if (fiber.alternate && fiber.alternate.type === wrapped) fiber.alternate.type = original;
}

function ownsPatch(patch: ChatPatch | null, fiber: ReactFiber): boolean {
  return !!patch && (fiber === patch.fiber || fiber === patch.fiber.alternate) && fiber.type === patch.wrapped;
}

function patchFiber(fiber: ReactFiber, wrapped: unknown): ChatPatch {
  const { type: original, alternate } = fiber;
  fiber.type = wrapped;
  if (alternate) alternate.type = wrapped;
  return { fiber, alternate, original, wrapped };
}

export function createKickChatPatchRegistry(): KickChatPatchRegistry {
  let messages: ChatPatch | null = null;
  let vod: ChatPatch | null = null;

  return {
    patchMessages: (fiber, wrap): boolean => {
      if (ownsPatch(messages, fiber)) return true;
      restorePatch(messages);
      messages = null;
      if (isForwardRefType(fiber.type)) {
        const original = fiber.type;
        messages = patchFiber(fiber, { ...original, render: wrap(original.render) });
        return true;
      }

      if (typeof fiber.type !== 'function') return false;
      messages = patchFiber(fiber, wrap(fiber.type as KickRenderFunction));
      return true;
    },
    patchVod: (fiber, wrap): void => {
      if (fiber && ownsPatch(vod, fiber)) return;
      restorePatch(vod);
      vod =
        fiber && typeof fiber.type === 'function' ? patchFiber(fiber, wrap(fiber.type as KickVodRenderFunction)) : null;
    },
    restore: (): void => {
      restorePatch(messages);
      restorePatch(vod);
      messages = null;
      vod = null;
    },
  };
}

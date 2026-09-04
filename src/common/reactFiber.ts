import type { ReactFiber } from '~/types/react';

const reactFiberPrefixes = ['__reactFiber$', '__reactInternalInstance$'];

export function getReactFiber(element: Element): ReactFiber | null {
  for (const key in element) {
    if (reactFiberPrefixes.some((prefix) => key.startsWith(prefix))) {
      return Reflect.get(element, key) as ReactFiber;
    }
  }
  return null;
}

export function findReactFiberParent<Props extends object>(
  element: Element,
  matches: (fiber: ReactFiber<Props>) => boolean,
  traversalLimit = 20,
): ReactFiber<Props> | null {
  let fiber = getReactFiber(element);

  for (let depth = 0; fiber && depth <= traversalLimit; depth += 1) {
    const candidate = fiber as ReactFiber<Props>;
    if (candidate.elementType && matches(candidate)) return candidate;
    fiber = fiber.return;
  }

  return null;
}

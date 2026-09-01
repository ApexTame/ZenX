import assert from 'node:assert/strict';
import test from 'node:test';
import { startAutoLeaveRaids } from '~/modules/auto-leave-raids/autoLeaveRaids';

test('rejects raids while the page is hidden and Kick replaces the raid button', (): void => {
  const mutationObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'MutationObserver');
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let disconnectCalled = false;
  let mutationCallback: MutationCallback = (): void => undefined;
  let timeoutCallback: (() => void) | undefined;
  let currentButtons: HTMLButtonElement[] = [];

  class TestMutationObserver {
    constructor(callback: MutationCallback) {
      mutationCallback = callback;
    }

    disconnect(): void {
      disconnectCalled = true;
    }

    observe(): void {}
  }

  Object.defineProperty(globalThis, 'MutationObserver', {
    configurable: true,
    value: TestMutationObserver,
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      clearTimeout: (): void => {
        timeoutCallback = undefined;
      },
      setTimeout: (callback: () => void): number => {
        timeoutCallback = callback;
        return 1;
      },
    },
  });

  const pageDocument = {
    body: {},
    querySelectorAll: (): HTMLButtonElement[] => currentButtons,
    visibilityState: 'hidden',
  } as unknown as Document;
  let staleButtonClicks = 0;
  let currentButtonClicks = 0;
  const staleButton = {
    click: (): void => void (staleButtonClicks += 1),
    disabled: false,
    textContent: 'Reject',
  } as HTMLButtonElement;
  const currentButton = {
    click: (): void => void (currentButtonClicks += 1),
    disabled: false,
    textContent: 'Reject',
  } as HTMLButtonElement;

  try {
    const cleanup = startAutoLeaveRaids(pageDocument);
    currentButtons = [staleButton];
    mutationCallback([], {} as MutationObserver);
    assert.ok(timeoutCallback);

    currentButtons = [currentButton];
    timeoutCallback();
    assert.equal(staleButtonClicks, 0);
    assert.equal(currentButtonClicks, 1);

    cleanup();
    assert.equal(disconnectCalled, true);
  } finally {
    if (mutationObserverDescriptor) {
      Object.defineProperty(globalThis, 'MutationObserver', mutationObserverDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'MutationObserver');
    }
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

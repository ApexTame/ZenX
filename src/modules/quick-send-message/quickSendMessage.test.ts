import assert from 'node:assert/strict';
import test from 'node:test';
import { isQuickSendShortcut } from './quickSendMessage';

test('recognizes Ctrl+Enter as the quick send shortcut', (): void => {
  assert.equal(
    isQuickSendShortcut({ key: 'Enter', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }),
    true,
  );
  assert.equal(
    isQuickSendShortcut({ key: 'Enter', ctrlKey: true, metaKey: true, shiftKey: false, altKey: false }),
    false,
  );
});

test('does not capture regular Enter or modified line breaks', (): void => {
  assert.equal(
    isQuickSendShortcut({ key: 'Enter', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }),
    false,
  );
  assert.equal(
    isQuickSendShortcut({ key: 'Enter', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }),
    false,
  );
  assert.equal(
    isQuickSendShortcut({ key: 'Space', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }),
    false,
  );
});

import { readEditorText, setEditorText } from '~/common/chat/chatEditor';
import { getChatHostFiber, watchChatInputs } from '~/common/chat/chatHost';
import { findReactComponent, watchReactHost } from '~/composables/UseReactHook';
import type { EditorState, KickEditor, KickEditorElement } from '~/types/editor';

interface MessageDraft {
  text: string;
  editor?: KickEditor;
  state?: EditorState;
}

interface ChannelHistory {
  messages: MessageDraft[];
  active: number;
}

const historyLimit = 50;
const channelLimit = 50;

function captureDraft(input: KickEditorElement): MessageDraft {
  const editor = input.__lexicalEditor;
  return {
    text: readEditorText(input),
    editor,
    state: editor?.getEditorState?.() ?? editor?._editorState,
  };
}

function restoreDraft(input: KickEditorElement, draft: MessageDraft): void {
  if (draft.editor && draft.editor === input.__lexicalEditor && draft.state && draft.editor.setEditorState) {
    try {
      draft.editor.setEditorState(draft.state);
      draft.editor.focus();
      return;
    } catch {
      // Fall back to text if Kick replaces the editor state.
    }
  }
  setEditorText(draft.text, input);
}

function suggestionsOpen(input: HTMLElement, host: HTMLElement): boolean {
  if (readEditorText(input).startsWith('/')) return true;
  const native = findReactComponent<Record<string, unknown>>(
    (fiber) => fiber.memoizedProps?.id === 'chat-emote-suggestion-panel',
    getChatHostFiber(host),
  )?.stateNode;
  const custom = host.querySelector<HTMLElement>('.zenx-autocomplete');
  return [native, custom].some((panel) => panel instanceof HTMLElement && panel.getBoundingClientRect().height > 0);
}

export function startSentMessageHistory(): () => void {
  const histories = new Map<string, ChannelHistory>();
  return watchChatInputs(({ input, host, channelSlug }) => {
    const route =
      channelSlug.toLocaleLowerCase() ||
      `${host.ownerDocument.location.hostname}${host.ownerDocument.location.pathname}`;
    const channel: ChannelHistory = histories.get(route) ?? { messages: [], active: 0 };
    histories.delete(route);
    histories.set(route, channel);
    channel.active += 1;
    const history = channel.messages;
    const ownedDrafts = new WeakSet<MessageDraft>();
    let index = -1;
    let draft: MessageDraft | null = null;
    let sendButton: HTMLButtonElement | null = null;
    const stopButton = watchReactHost(
      (props, fiber) =>
        props.id === 'send-message-button' && fiber.stateNode instanceof HTMLElement && host.contains(fiber.stateNode),
      (button) => {
        if (!(button instanceof HTMLButtonElement)) return (): void => undefined;
        sendButton = button;
        return (): void => {
          if (sendButton === button) sendButton = null;
        };
      },
      { document: host.ownerDocument, id: 'send-message-button' },
    );

    const remember = (): void => {
      if (sendButton?.disabled || sendButton?.getAttribute('aria-disabled') === 'true') return;
      const message = captureDraft(input);
      if (!message.text || message.text.startsWith('/')) return;
      if (history.at(-1)?.text !== message.text) {
        ownedDrafts.add(message);
        history.push(message);
        if (history.length > historyLimit) history.shift();
      }
      index = -1;
      draft = null;
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.target instanceof Node)) return;
      if (!input.contains(event.target) || event.isComposing) return;

      if (event.key === 'Enter') {
        if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !suggestionsOpen(input, host)) {
          remember();
        }
        return;
      }
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || suggestionsOpen(input, host)) return;

      if (!history.length || (index === -1 && event.key === 'ArrowDown')) return;

      if (event.key === 'ArrowUp') {
        if (index === -1) draft = captureDraft(input);
        index = index === -1 ? history.length - 1 : Math.max(0, index - 1);
        restoreDraft(input, history[index]);
      } else {
        index += 1;
        restoreDraft(input, index < history.length ? history[index] : (draft ?? { text: '' }));
        if (index === history.length) index = -1;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const onClick = (event: MouseEvent): void => {
      if (event.target instanceof Node && sendButton?.contains(event.target)) remember();
    };

    host.addEventListener('keydown', onKeyDown, true);
    host.addEventListener('click', onClick, true);
    return (): void => {
      stopButton();
      host.removeEventListener('keydown', onKeyDown, true);
      host.removeEventListener('click', onClick, true);
      // Another input may still be using its own rich drafts in this channel.
      history.forEach((message, i) => {
        if (ownedDrafts.has(message)) history[i] = { text: message.text };
      });
      channel.active -= 1;
      if (!channel.active && !history.length) histories.delete(route);
      if (histories.size > channelLimit) {
        for (const [key, entry] of histories) {
          if (entry.active) continue;
          histories.delete(key);
          break;
        }
      }
    };
  });
}

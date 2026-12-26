import { insertEditorEmote } from '~/modules/chat/emote-button/emoteEditor';
import { getLoadedEmotes } from '~/store/emotes/emoteStore';
import type { ChatEmote, EmoteMap } from '~/types/emotes';
import type { KickEditor, KickEditorElement } from '~/types/editor';

export type TypedEmoteMode = 'auto-capitalize' | 'only-caps';

const caseInsensitiveEmotes = new WeakMap<EmoteMap, EmoteMap>();

export function getTypedEmote(text: string, caret: number, emotes: EmoteMap, mode: TypedEmoteMode): ChatEmote | null {
  const name = text.slice(0, caret).match(/(?:^|\s)([^\s]{1,50})\s$/u)?.[1];
  if (!name) return null;

  if (mode === 'only-caps' && name !== name.toLocaleUpperCase()) return null;

  const exact = emotes.get(name);
  if (exact) return exact.locked ? null : exact;

  let matches = caseInsensitiveEmotes.get(emotes);
  if (!matches) {
    matches = new Map();
    for (const emote of emotes.values()) {
      if (!emote.locked) matches.set(emote.name.toLocaleUpperCase(), emote);
    }
    caseInsensitiveEmotes.set(emotes, matches);
  }

  return matches.get(name.toLocaleUpperCase()) ?? null;
}

function readTypedEmote(editor: KickEditor, mode: TypedEmoteMode): ChatEmote | null {
  const state = editor.getEditorState?.() ?? editor._editorState;
  if (!state.read) return null;

  let emote: ChatEmote | null = null;
  state.read(() => {
    const selection = state._selection;
    if (
      !selection ||
      selection.anchor.type !== 'text' ||
      selection.anchor.key !== selection.focus.key ||
      selection.anchor.offset !== selection.focus.offset
    ) {
      return;
    }

    const text = selection.anchor.getNode?.().getTextContent() ?? '';
    emote = getTypedEmote(text, selection.anchor.offset, getLoadedEmotes(), mode);
  });
  return emote;
}

export function mountTypedEmotes(mode: TypedEmoteMode): () => void {
  const handleSpace = (event: KeyboardEvent): void => {
    if (event.key !== ' ' || event.isComposing) return;
    if (!(event.target instanceof Element)) return;

    const input = event.target.closest<KickEditorElement>('#chat-input-wrapper [contenteditable]');
    const editor = input?.__lexicalEditor;
    if (!editor) return;

    const emote = readTypedEmote(editor, mode);
    if (!emote) return;

    insertEditorEmote(emote, { input, replaceBefore: emote.name.length + 1 });
  };

  window.addEventListener('keyup', handleSpace, true);
  return (): void => window.removeEventListener('keyup', handleSpace, true);
}

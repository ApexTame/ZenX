import type { ChatEmote } from '~/types/emotes';
import { findReactComponent, getReactFiber } from '~/composables/UseReactHook';

import { asRecord } from '~/common/objects';
import type { EditorNode, EditorNodeConstructor, EditorSelection, KickEditor, KickEditorElement } from '~/types/editor';

const capturedSelections = new WeakMap<KickEditor, EditorSelection>();
const sevenTvEmotes = new WeakMap<EditorNode, ChatEmote>();
const trackedEditors = new WeakSet<KickEditor>();
const clonePatches = new WeakMap<EditorNodeConstructor, { references: number; restore: () => void }>();
let nextSevenTvNodeId = -1;

interface InsertEditorEmoteOptions {
  input: KickEditorElement | null;
  replaceBefore?: number;
  restoreCapturedSelection?: boolean;
}

export function getEmoteInput(wrapper: HTMLElement): KickEditorElement | null {
  const input = findReactComponent<Record<string, unknown>>(
    (fiber) => fiber.memoizedProps?.contentEditable === true,
    getReactFiber(wrapper),
  )?.stateNode;
  return input instanceof HTMLElement ? (input as KickEditorElement) : null;
}

function getSelectionContext(selection: EditorSelection): { before: string; after: string } {
  if (
    selection.anchor.type !== 'text' ||
    selection.anchor.key !== selection.focus.key ||
    selection.anchor.offset !== selection.focus.offset
  ) {
    return { before: '', after: '' };
  }

  const text = selection.anchor.getNode?.().getTextContent() ?? '';
  return {
    before: text[selection.anchor.offset - 1] ?? '',
    after: text[selection.anchor.offset] ?? '',
  };
}

function insertWithSpacing(selection: EditorSelection, node: EditorNode): void {
  const context = getSelectionContext(selection);
  if (context.before && !/\s/u.test(context.before)) selection.insertText(' ');
  selection.insertNodes([node]);
  if (!context.after || !/\s/u.test(context.after)) selection.insertText(' ');
}

function createSevenTvImage(nativeElement: unknown, emote: ChatEmote): unknown {
  const element = asRecord(nativeElement);
  if (!element || !('$$typeof' in element)) return nativeElement;
  const nativeProps = asRecord(element.props) ?? {};
  const nativeStyle = asRecord(nativeProps.style) ?? {};

  return {
    ...element,
    type: 'img',
    ref: null,
    props: {
      src: emote.imageUrl,
      srcSet: getSevenTvSrcSet(emote.imageUrl),
      alt: emote.name,
      title: emote.name,
      draggable: false,
      decoding: 'async',
      ...(typeof nativeProps.className === 'string' ? { className: nativeProps.className } : {}),
      style: {
        ...nativeStyle,
        display: 'inline-block',
        width: '20px',
        height: '20px',
        objectFit: 'contain',
      },
    },
  };
}

function renderSevenTvNode(node: EditorNode, emote: ChatEmote): EditorNode {
  const nativeDecorate = node.decorate;
  sevenTvEmotes.set(node, emote);
  // Keep methods out of the node's serializable fields.
  Object.defineProperties(node, {
    decorate: {
      value(this: EditorNode, ...args: unknown[]): unknown {
        return createSevenTvImage(nativeDecorate.apply(this, args), emote);
      },
    },
    getTextContent: { value: () => emote.name },
  });
  return node;
}

interface LexicalEmoteNode extends EditorNodeConstructor {
  clone?: (node: EditorNode) => EditorNode;
}

// Lexical copies nodes for edits. Carry the renderer onto those copies without retaining deleted nodes or history.
function retainClonePatch(EmoteNode: LexicalEmoteNode): (() => void) | undefined {
  let patch = clonePatches.get(EmoteNode);
  if (!patch) {
    const nativeClone = EmoteNode.clone;
    if (typeof nativeClone !== 'function') return;
    const clone = function (this: LexicalEmoteNode, node: EditorNode): EditorNode {
      const copy = nativeClone.call(this, node);
      const emote = sevenTvEmotes.get(node);
      return emote ? renderSevenTvNode(copy, emote) : copy;
    };
    if (!Reflect.set(EmoteNode, 'clone', clone)) return;
    patch = {
      references: 0,
      restore: () => {
        if (EmoteNode.clone === clone) Reflect.set(EmoteNode, 'clone', nativeClone);
      },
    };
    clonePatches.set(EmoteNode, patch);
  }
  patch.references++;
  return () => {
    if (--patch.references) return;
    patch.restore();
    clonePatches.delete(EmoteNode);
  };
}

function trackSevenTvCopies(
  editor: KickEditor & { registerRootListener?: (listener: (root: HTMLElement | null) => void) => () => void },
  EmoteNode: LexicalEmoteNode,
): void {
  if (trackedEditors.has(editor) || typeof editor.registerRootListener !== 'function') return;
  trackedEditors.add(editor);
  let release: (() => void) | undefined;
  editor.registerRootListener((root) => {
    if (root) release ??= retainClonePatch(EmoteNode);
    else {
      release?.();
      release = undefined;
    }
  });
}

function createEmoteNode(editor: KickEditor, emote: ChatEmote): EditorNode | null {
  const EmoteNode = editor._nodes.get('custom-emote')?.klass;
  if (!EmoteNode) return null;
  if (emote.provider === 'kick') return new EmoteNode(Number(emote.id), emote.name);
  if (typeof EmoteNode.prototype.decorate !== 'function') return null;
  trackSevenTvCopies(editor, EmoteNode);
  return renderSevenTvNode(new EmoteNode(nextSevenTvNodeId--, emote.name), emote);
}

export function captureEditorSelection(input: KickEditorElement | null): void {
  const editor = input?.__lexicalEditor;
  if (!editor) return;

  const capture = (): void => {
    const selection = editor._editorState._selection;
    if (selection) capturedSelections.set(editor, selection.clone?.() ?? selection);
  };

  if (editor._editorState._selection) capture();
  else editor.focus(capture, { defaultSelection: 'rootEnd' });
}

export function prefixEditorQuery(query: string, prefix: ':' | '/', input: KickEditorElement | null): boolean {
  const editor = input?.__lexicalEditor;
  if (!editor) return false;

  let inserted = false;
  editor.update(() => {
    const state = editor._pendingEditorState ?? editor._editorState;
    const selection = state._selection;
    if (
      !selection ||
      selection.anchor.type !== 'text' ||
      selection.anchor.key !== selection.focus.key ||
      selection.anchor.offset !== selection.focus.offset
    ) {
      return;
    }

    const textNode = selection.anchor.getNode?.();
    const start = selection.anchor.offset - query.length;
    if (!textNode || start < 0 || textNode.getTextContent().slice(start, selection.anchor.offset) !== query) return;

    selection.setTextNodeRange(textNode, start, textNode, selection.anchor.offset);
    selection.insertText(`${prefix}${query}`);
    inserted = true;
  });
  return inserted;
}

export function insertEditorEmote(emote: ChatEmote, options: InsertEditorEmoteOptions): void {
  const editor = options.input?.__lexicalEditor;
  if (!editor) return;
  const replaceBefore = options.replaceBefore ?? 0;

  const insert = (): void => {
    editor.update(() => {
      const state = editor._pendingEditorState ?? editor._editorState;
      const captured = options.restoreCapturedSelection ? capturedSelections.get(editor) : undefined;
      if (captured) {
        state._selection = captured.clone?.() ?? captured;
        capturedSelections.delete(editor);
      }
      const selection = state._selection;
      if (!selection) return;

      const textNode = selection.anchor.getNode?.();
      if (
        replaceBefore > 0 &&
        textNode &&
        selection.anchor.type === 'text' &&
        selection.anchor.key === selection.focus.key &&
        selection.anchor.offset === selection.focus.offset &&
        selection.anchor.offset >= replaceBefore
      ) {
        selection.setTextNodeRange(
          textNode,
          selection.anchor.offset - replaceBefore,
          textNode,
          selection.anchor.offset,
        );
      }

      const node = createEmoteNode(editor, emote);
      if (node) insertWithSpacing(selection, node);
      else selection.insertText(`${emote.name} `);
    });
  };

  if ((options.restoreCapturedSelection && capturedSelections.has(editor)) || editor._editorState._selection) insert();
  else editor.focus(insert, { defaultSelection: 'rootEnd' });
}

export function getSevenTvSrcSet(imageUrl: string): string {
  const oneScale = imageUrl.replace('/2x.webp', '/1x.webp');
  const fourScale = imageUrl.replace('/2x.webp', '/4x.webp');
  return `${oneScale} 1x, ${imageUrl} 2x, ${fourScale} 4x`;
}

import { setEditorText } from '~/common/chat/chatEditor';
import { watchChatInputs } from '~/common/chat/chatHost';
import { getNativeKickEmote } from '~/common/emotes';
import { insertEditorEmote } from '~/modules/chat/emote-button/emoteEditor';
import { getLoadedEmotes } from '~/store/emotes/emoteStore';
import { toggleRootAppearance } from '~/store/rootAppearance';
import type { ChatEmote } from '~/types/emotes';
import type { KickEditorElement } from '~/types/editor';

const messageBodySelector = '.zenx-chat-message-body';
const zeroWidthCharacters = /[\u200B\u2060\uFEFF]/gu;

export type QuickCopyMode = 'disabled' | 'emote-only' | 'emote-text' | 'text-only';

function isQuickCopyMode(value: string): value is QuickCopyMode {
  return value === 'disabled' || value === 'emote-only' || value === 'emote-text' || value === 'text-only';
}

export function parseCopiedEmote(name: string, source: string): ChatEmote | null {
  const sevenTvId = source.match(/cdn\.7tv\.app\/emote\/([^/]+)/u)?.[1];
  const kickId = source.match(/files\.kick\.com\/emotes\/([^/]+)/u)?.[1];
  const provider = sevenTvId ? 'seventv' : kickId ? 'kick' : null;
  const id = sevenTvId ?? kickId;
  if (!provider || !id) return null;

  return {
    id,
    name,
    imageUrl: source,
    provider,
    scope: 'global',
    setName: provider === 'seventv' ? '7TV' : 'Kick',
  };
}

function readEmote(image: HTMLImageElement): ChatEmote | null {
  const name = (image.alt || image.title).trim();
  const source = image.getAttribute('src') ?? image.currentSrc;
  const emote = name && source ? parseCopiedEmote(name, source) : null;
  if (emote?.provider !== 'kick') return emote;
  return getNativeKickEmote(getLoadedEmotes(), emote.id) ?? { ...emote, locked: true };
}

function collectMessageParts(node: Node, parts: string[], textOnly: boolean): void {
  if (node.nodeType === Node.TEXT_NODE) {
    parts.push(node.textContent ?? '');
    return;
  }

  if (!(node instanceof HTMLElement) || node.classList.contains('zenx-clip-embed')) return;
  if (node instanceof HTMLImageElement) {
    if (textOnly) return;
    const emote = readEmote(node);
    if (!emote) parts.push(node.alt || node.title);
    else if (!emote.locked) parts.push(emote.name);
    return;
  }

  node.childNodes.forEach((child) => collectMessageParts(child, parts, textOnly));
}

function insertText(body: Element, input: KickEditorElement, textOnly: boolean): void {
  const parts: string[] = [];
  body.childNodes.forEach((child) => collectMessageParts(child, parts, textOnly));
  const text = parts.join('').replace(zeroWidthCharacters, '').trim();
  if (!text) return;

  setEditorText(text, input);
  input.focus();
}

function insertEmote(emote: ChatEmote, input: KickEditorElement): void {
  insertEditorEmote(emote, { input });
  input.focus();
}

export function mountQuickCopy(mode: string): () => void {
  if (!isQuickCopyMode(mode) || mode === 'disabled') return (): void => undefined;
  const modeClass = `zenx-quick-copy-${mode}`;

  toggleRootAppearance('zenx-quick-copy', true);
  toggleRootAppearance(modeClass, true);

  const stopInputs = watchChatInputs(({ input, host }) => {
    const handleMessageClick = (event: MouseEvent): void => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      const body = event.target.closest(messageBodySelector);
      if (!body?.closest('.zenx-chat-message-container') || !input.isContentEditable) return;

      const clickedEmote = event.target.closest<HTMLImageElement>('img.zenx-chat-emote');
      if (clickedEmote) {
        if (mode === 'text-only') return;
        const emote = readEmote(clickedEmote);
        if (!emote || emote.locked) return;
        insertEmote(emote, input);
        return;
      }

      if (mode === 'emote-only' || event.target.closest('a, button, input, textarea, select')) return;
      const textOnly = mode === 'text-only';
      if (textOnly && !event.target.closest('.zenx-text-token')) return;
      insertText(body, input, textOnly);
    };

    host.addEventListener('click', handleMessageClick);
    return (): void => host.removeEventListener('click', handleMessageClick);
  });

  return (): void => {
    stopInputs();
    toggleRootAppearance('zenx-quick-copy', false);
    toggleRootAppearance(modeClass, false);
  };
}

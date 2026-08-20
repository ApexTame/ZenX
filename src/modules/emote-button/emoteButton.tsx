/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { EmoteMenu } from '~/app/chat/emote-menu/EmoteMenu';
import { EmoteSuggestions } from '~/app/chat/emote-menu/EmoteSuggestions';
import { Tooltip } from '~/app/settings/components/Tooltip';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { getChannelSlug } from '~/common/chat';
import { useChannelEmotes } from '~/composables/useEmotes';
import type { ChatEmote } from '~/types/emotes';
import { captureEditorSelection, insertEditorEmote } from '~/modules/emote-button/emoteEditor';
import { useChatFeature } from '~/composables/useChatFeature';

function getMenuPosition(): React.CSSProperties {
  const wrapper = document.querySelector<HTMLElement>('#chat-input-wrapper');
  if (!wrapper) return {};
  const bounds = wrapper.getBoundingClientRect();
  const width = Math.min(316, window.innerWidth - 20);

  return {
    width,
    height: Math.min(460, Math.max(260, bounds.top - 18)),
    left: Math.max(10, Math.min(bounds.right - width, window.innerWidth - width - 10)),
    bottom: window.innerHeight - bounds.top + 9,
  };
}

function EmoteButton({ channelSlug }: { channelSlug: string }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<React.CSSProperties>({});
  const { emotes, loading } = useChannelEmotes(channelSlug);
  const suggestionsEnabled = useChatFeature('emoteSuggestions');
  const close = useCallback((): void => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const updatePosition = (): void => setPosition(getMenuPosition());
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    const closeOutside = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.zenx-emote-menu, .zenx-emote-menu-button')) close();
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return (): void => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [close, open]);

  const select = (emote: ChatEmote): void => {
    insertEditorEmote(emote, { restoreCapturedSelection: true });
    close();
  };

  return (
    <>
      <Tooltip content="ZenX emotes">
        <button
          className="zenx-emote-menu-button"
          aria-label="Open ZenX emote menu"
          aria-expanded={open}
          onPointerDown={captureEditorSelection}
          onClick={() => setOpen((current) => !current)}
        >
          <ZenXIcon />
        </button>
      </Tooltip>
      {open &&
        createPortal(
          <div className="zenx-emote-menu-container" style={position}>
            <EmoteMenu emotes={emotes} loading={loading} onClose={close} onSelect={select} />
          </div>,
          document.body,
        )}
      <EmoteSuggestions emotes={emotes} enabled={suggestionsEnabled} />
    </>
  );
}

export function mountEmoteButton(): () => void {
  let buttonRoot: ReturnType<typeof createRoot> | null = null;
  let mountPoint: HTMLSpanElement | null = null;
  let nativeButton: HTMLButtonElement | null = null;
  let mountedWrapper: HTMLElement | null = null;
  let mountedSlug: string | null = null;

  const clearMount = (): void => {
    buttonRoot?.unmount();
    buttonRoot = null;
    if (mountPoint?.isConnected && nativeButton) mountPoint.replaceWith(nativeButton);
    mountPoint = null;
    nativeButton = null;
    mountedWrapper = null;
    mountedSlug = null;
  };

  const mount = (): void => {
    const wrapper = document.querySelector<HTMLElement>('#chat-input-wrapper');
    const slug = getChannelSlug(window.location.pathname);
    if (!wrapper || !slug) {
      if (mountedWrapper) clearMount();
      return;
    }

    if (wrapper === mountedWrapper && mountPoint?.isConnected) {
      if (slug !== mountedSlug) {
        mountedSlug = slug;
        buttonRoot?.render(<EmoteButton channelSlug={slug} />);
      }
      return;
    }

    const button = wrapper.querySelector<HTMLButtonElement>(':scope > button');
    if (!button) return;
    clearMount();

    const container = document.createElement('span');
    container.className = 'zenx-emote-menu-button-root';
    button.replaceWith(container);
    nativeButton = button;
    mountPoint = container;
    mountedWrapper = wrapper;
    mountedSlug = slug;
    buttonRoot = createRoot(container);
    buttonRoot.render(<EmoteButton channelSlug={slug} />);
  };

  mount();
  const observer = new MutationObserver(mount);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    clearMount();
  };
}

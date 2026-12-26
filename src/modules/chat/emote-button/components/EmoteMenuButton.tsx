import { createPortal } from 'react-dom';
import { EmoteMenu } from '~/app/chat/emote-menu/EmoteMenu';
import { EmoteSuggestions } from '~/app/chat/emote-menu/EmoteSuggestions';
import { Tooltip } from '~/UI/Tooltip';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { useEmoteLoadState, useLoadedEmoteList } from '~/composables/useEmotes';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useEmoteMenuButton } from '~/modules/chat/emote-button/useEmoteMenuButton';

export function EmoteButton({ wrapper, order }: { wrapper: HTMLElement; order?: number }): React.JSX.Element {
  const { buttonRef, menuRef, open, position, close, select, toggle, captureSelection } = useEmoteMenuButton(wrapper);
  const emotes = useLoadedEmoteList();
  const { loading } = useEmoteLoadState();
  const suggestionsEnabled = useToggleSetting('emote-suggestions', true);
  return (
    <>
      <Tooltip content="ZenX emotes">
        <button
          ref={buttonRef}
          className="zenx-emote-menu-button"
          style={order === undefined ? undefined : { order }}
          aria-label="Open ZenX emote menu"
          aria-expanded={open}
          onPointerDown={captureSelection}
          onClick={toggle}
        >
          <ZenXIcon />
        </button>
      </Tooltip>
      {open &&
        createPortal(
          <div ref={menuRef} className="zenx-emote-menu-float" style={position}>
            <EmoteMenu emotes={emotes} loading={loading} onClose={close} onSelect={select} />
          </div>,
          document.body,
        )}
      <EmoteSuggestions wrapper={wrapper} emotes={emotes} enabled={suggestionsEnabled} />
    </>
  );
}

import { createPortal } from 'react-dom';
import { EmoteMenu } from '~/app/chat/emote-menu/EmoteMenu';
import { EmoteSuggestions } from '~/app/chat/emote-menu/EmoteSuggestions';
import { Tooltip } from '~/app/settings/components/Tooltip';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { useLoadedEmoteList } from '~/composables/useEmotes';
import { useChatFeature } from '~/composables/useChatFeature';
import { useEmoteMenuButton } from '~/modules/emote-button/useEmoteMenuButton';

export function EmoteButton({
  wrapper,
  controls,
}: {
  wrapper: HTMLElement;
  controls?: HTMLElement;
}): React.JSX.Element {
  const { buttonRef, open, position, close, select, toggle, captureSelection } = useEmoteMenuButton(wrapper, controls);
  const emotes = useLoadedEmoteList();
  const loading = emotes.length === 0;
  const suggestionsEnabled = useChatFeature('emoteSuggestions');
  return (
    <>
      <Tooltip content="ZenX emotes">
        <button
          ref={buttonRef}
          className="zenx-emote-menu-button"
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
          <div className="zenx-emote-menu-container" style={position}>
            <EmoteMenu emotes={emotes} loading={loading} onClose={close} onSelect={select} />
          </div>,
          document.body,
        )}
      <EmoteSuggestions wrapper={wrapper} emotes={emotes} enabled={suggestionsEnabled} />
    </>
  );
}

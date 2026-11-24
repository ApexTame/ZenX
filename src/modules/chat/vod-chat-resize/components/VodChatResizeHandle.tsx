import { createPortal } from 'react-dom';
import { VodChatWidthMax, VodChatWidthMin } from '~/modules/chat/vod-chat-resize/vodChatResize';
import { useVodChatResize } from '~/modules/chat/vod-chat-resize/useVodChatResize';

interface VodChatResizeHandleProps {
  chat: HTMLElement;
  width: number;
  onWidthCommit: (width: number) => void;
}

export function VodChatResizeHandle({ chat, width, onWidthCommit }: VodChatResizeHandleProps): React.JSX.Element {
  const { tooltip, startResizing, handleKeyDown } = useVodChatResize(chat, width, onWidthCommit);
  return (
    <>
      <div
        className="zenx-vod-chat-resize-handle"
        data-active={tooltip ? '' : undefined}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chatroom"
        aria-valuemax={VodChatWidthMax}
        aria-valuemin={VodChatWidthMin}
        aria-valuenow={tooltip?.width ?? width}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={startResizing}
      />
      {tooltip &&
        createPortal(
          <div
            className="zenx-tooltip zenx-vod-chat-resize-tooltip"
            data-variant="kick"
            data-placement="left"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            <div className="zenx-tooltip-content">{tooltip.width}px</div>
          </div>,
          document.body,
        )}
    </>
  );
}

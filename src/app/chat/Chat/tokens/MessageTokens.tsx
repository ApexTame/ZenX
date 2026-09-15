import { tokenizeChatMessage } from '~/common/chat/tokenizeChatMessage';
import type { KickChatSender, MentionClickHandler } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';
import { EmoteToken } from '~/app/chat/Chat/tokens/EmoteToken';
import { LinkToken } from '~/app/chat/Chat/tokens/LinkToken';

interface MessageTokensProps {
  content: string;
  emotes: EmoteMap;
  chatters?: Map<string, KickChatSender>;
  onMentionClick?: MentionClickHandler;
  showClipPreviews?: boolean;
}

export function MessageTokens({
  content,
  emotes,
  chatters,
  onMentionClick,
  showClipPreviews = false,
}: MessageTokensProps): React.JSX.Element {
  const tokens = tokenizeChatMessage(content, emotes);

  return (
    <>
      {tokens.map((token, index) => {
        if (token.kind === 'emote') {
          const emote = emotes.get(token.name);
          return (
            <EmoteToken
              key={`${token.id}-${index}`}
              id={token.id}
              name={token.name}
              imageUrl={token.imageUrl}
              zeroWidth={token.zeroWidth}
              provider={emote?.provider === 'seventv' ? '7TV' : 'Kick'}
              setName={emote?.setName}
            />
          );
        }

        if (token.kind === 'link') {
          return (
            <LinkToken
              key={`link-${index}`}
              url={token.url}
              content={token.content}
              showClipPreview={showClipPreviews}
            />
          );
        }

        if (token.kind === 'mention') {
          const mentionedUser = chatters?.get(token.username.toLocaleLowerCase());
          const username = mentionedUser?.username ?? token.username;
          const style = mentionedUser?.identity.color ? { color: mentionedUser.identity.color } : undefined;

          if (onMentionClick) {
            return (
              <button
                key={`mention-${index}`}
                className="zenx-chat-message-mention clickable"
                style={style}
                aria-label={`Open ${username} user card`}
                title={`@${username}`}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  onMentionClick(username, event.clientX, event.clientY);
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  onMentionClick(username, bounds.left, bounds.bottom);
                }}
              >
                {token.content}
              </button>
            );
          }

          return (
            <span key={`mention-${index}`} className="zenx-chat-message-mention" style={style} title={`@${username}`}>
              {token.content}
            </span>
          );
        }

        return (
          <span key={`text-${index}`} className="zenx-chat-text">
            {token.content}
          </span>
        );
      })}
    </>
  );
}

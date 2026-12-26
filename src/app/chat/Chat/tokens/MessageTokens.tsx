import { memo, useMemo } from 'react';
import { tokenizeChatMessage } from '~/common/chat/tokenizeChatMessage';
import { MentionToken } from '~/app/chat/Chat/tokens/MentionToken';
import type { EmoteMap } from '~/types/emotes';
import { EmoteToken } from '~/app/chat/Chat/tokens/EmoteToken';
import { LinkToken } from '~/app/chat/Chat/tokens/LinkToken';

interface MessageTokensProps {
  content: string;
  emotes: EmoteMap;
  showUrlPreviews?: boolean;
  interactiveMentions?: boolean;
  interactiveLinks?: boolean;
}

export const MessageTokens = memo(function MessageTokens({
  content,
  emotes,
  showUrlPreviews = false,
  interactiveMentions = false,
  interactiveLinks = true,
}: MessageTokensProps): React.JSX.Element {
  const tokens = useMemo(() => tokenizeChatMessage(content, emotes), [content, emotes]);

  return (
    <>
      {tokens.map((token, index) => {
        if (token.kind === 'emote') {
          return (
            <EmoteToken
              key={`${token.id}-${index}`}
              id={token.id}
              name={token.name}
              imageUrl={token.imageUrl}
              zeroWidth={token.zeroWidth}
              provider={token.provider === 'seventv' ? '7TV' : 'Kick'}
              setName={token.setName}
            />
          );
        }

        if (token.kind === 'link') {
          return interactiveLinks ? (
            <LinkToken key={`link-${index}`} url={token.url} content={token.content} showUrlPreview={showUrlPreviews} />
          ) : (
            <span key={`link-${index}`} className="zenx-link-token">
              {token.content}
            </span>
          );
        }

        if (token.kind === 'mention') {
          return interactiveMentions ? (
            <MentionToken key={`mention-${index}`} username={token.username} content={token.content} />
          ) : (
            <span key={`mention-${index}`} className="zenx-mention-token" title={`@${token.username}`}>
              {token.content}
            </span>
          );
        }

        return (
          <span key={`text-${index}`} className="zenx-text-token">
            {token.content}
          </span>
        );
      })}
    </>
  );
});

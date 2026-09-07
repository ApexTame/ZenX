import { createContext, useContext } from 'react';
import type { ComponentType, ReactNode } from 'react';
import {
  getBadgeImageUrl,
  getBadgeKeyFromPath,
  getBadgeLookupKeys,
  getDisplayedImageBadges,
  getImageBadgeKeys,
  getImageBadgeTooltip,
  getLevelBadgeCount,
  getSubscriberBadgeImage,
  getTextBadgeTooltip,
  isSubscriberLevelBadge,
} from '~/common/chat/badgePresentation';
import type { BadgeComponentProps } from '~/types/badges';
import type { SubscriberBadge } from '~/types/channel';
import type { KickChatSender } from '~/types/chat';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { useChatFeature } from '~/composables/useChatFeature';
import { useSevenTvCosmetics } from '~/composables/useSeventvCosmetics';

interface BadgeFile {
  Badge?: ComponentType<BadgeComponentProps>;
  Sprite?: ComponentType;
}

const badgeFiles = import.meta.glob<BadgeFile>('../../../assets/Icons/Kick/Badges/*Badge.tsx', { eager: true });
const badgeComponents: Record<string, ComponentType<BadgeComponentProps>> = {};
const badgeSprites: Array<{ key: string; Sprite: ComponentType }> = [];
const SubscriberBadges = createContext<SubscriberBadge[]>([]);

for (const [path, file] of Object.entries(badgeFiles)) {
  const badgeKey = getBadgeKeyFromPath(path);
  if (badgeKey && file.Badge) badgeComponents[badgeKey] = file.Badge;
  if (badgeKey && file.Sprite) badgeSprites.push({ key: badgeKey, Sprite: file.Sprite });
}

interface BadgesProps {
  sender: KickChatSender;
  includeSprites?: boolean;
}

interface SubscriberBadgeProviderProps {
  badges: SubscriberBadge[];
  children: ReactNode;
}

export function SubscriberBadgeProvider({ badges, children }: SubscriberBadgeProviderProps): React.JSX.Element {
  return <SubscriberBadges value={badges}>{children}</SubscriberBadges>;
}

export function Badges({ sender, includeSprites = true }: BadgesProps): React.JSX.Element | null {
  const subscriberBadges = useContext(SubscriberBadges);
  const showAllBadges = useChatFeature('allBadges');
  const showSevenTvBadges = useChatFeature('sevenTvBadges');
  const imageBadges = getDisplayedImageBadges(sender.identity.badges_v2 ?? [], showAllBadges);
  const imageBadgeKeys = getImageBadgeKeys(imageBadges);
  const textBadges = (sender.identity.badges ?? []).filter(
    (badge) =>
      !getBadgeLookupKeys(badge).some((key) => imageBadgeKeys.has(key)) ||
      (getBadgeLookupKeys(badge).includes('subscriber') && imageBadges.some(isSubscriberLevelBadge)),
  );
  const level = getLevelBadgeCount(sender.identity.badges ?? []);
  const sevenTvBadge = useSevenTvCosmetics(sender.id, showSevenTvBadges)?.badge ?? null;

  if (!imageBadges.length && !textBadges.length && !sevenTvBadge) return null;

  return (
    <span className="zenx-chat-user-badge-list">
      {includeSprites && badgeSprites.map(({ key, Sprite }) => <Sprite key={key} />)}
      {imageBadges.map((badge) => {
        const imageUrl = getBadgeImageUrl(badge.image_url);
        const badgeKey = getBadgeLookupKeys({ type: badge.badge_type, text: badge.name }).find(
          (key) => badgeComponents[key],
        );
        const Badge = badgeKey ? badgeComponents[badgeKey] : null;

        return (
          <Tooltip
            key={`${badge.badge_type}-${badge.name}`}
            content={getImageBadgeTooltip(badge, level)}
            variant="chat"
          >
            <span className="zenx-chat-badge">
              {imageUrl ? (
                <img className="zenx-chat-badge-image" src={imageUrl} alt={badge.name} />
              ) : Badge ? (
                <Badge width={14} height={14} badge={{ type: badge.badge_type, text: badge.name }} />
              ) : (
                <span className="zenx-chat-badge-text">{badge.name.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
          </Tooltip>
        );
      })}
      {textBadges.map((badge) => {
        const badgeKey = getBadgeLookupKeys(badge).find((key) => badgeComponents[key]);
        const Badge = badgeKey ? badgeComponents[badgeKey] : null;
        const subscriberImage = getSubscriberBadgeImage(subscriberBadges, badge);

        return (
          <Tooltip key={`${badge.type}-${badge.text}`} content={getTextBadgeTooltip(badge)} variant="chat">
            <span className="zenx-chat-badge">
              {subscriberImage ? (
                <img className="zenx-chat-badge-image" src={subscriberImage} alt={badge.text} />
              ) : Badge ? (
                <Badge width={14} height={14} badge={badge} />
              ) : (
                <span className="zenx-chat-badge-text">{badge.text.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
          </Tooltip>
        );
      })}
      {sevenTvBadge && (
        <Tooltip content={sevenTvBadge.tooltip || sevenTvBadge.name} variant="chat">
          <span className="zenx-chat-badge">
            <img
              className="zenx-chat-badge-image"
              src={`https://cdn.7tv.app/badge/${sevenTvBadge.id}/1x.webp`}
              srcSet={`https://cdn.7tv.app/badge/${sevenTvBadge.id}/2x.webp 2x, https://cdn.7tv.app/badge/${sevenTvBadge.id}/3x.webp 3x`}
              alt={sevenTvBadge.name}
            />
          </span>
        </Tooltip>
      )}
    </span>
  );
}

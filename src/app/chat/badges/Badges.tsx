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
import { ChatBadge } from '~/app/chat/badges/ChatBadge';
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
}

interface SubscriberBadgeProviderProps {
  badges: SubscriberBadge[];
  children: ReactNode;
}

export function SubscriberBadgeProvider({ badges, children }: SubscriberBadgeProviderProps): React.JSX.Element {
  return (
    <SubscriberBadges value={badges}>
      {badgeSprites.map(({ key, Sprite }) => (
        <Sprite key={key} />
      ))}
      {children}
    </SubscriberBadges>
  );
}

export function Badges({ sender }: BadgesProps): React.JSX.Element | null {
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
      {imageBadges.map((badge) => {
        const imageUrl = getBadgeImageUrl(badge.image_url);
        const badgeKey = getBadgeLookupKeys({ type: badge.badge_type, text: badge.name }).find(
          (key) => badgeComponents[key],
        );
        const Badge = badgeKey ? badgeComponents[badgeKey] : null;

        return (
          <ChatBadge
            key={`${badge.badge_type}-${badge.name}`}
            label={badge.name}
            tooltip={getImageBadgeTooltip(badge, level)}
            imageUrl={imageUrl}
          >
            {Badge ? <Badge width={14} height={14} badge={{ type: badge.badge_type, text: badge.name }} /> : null}
          </ChatBadge>
        );
      })}
      {textBadges.map((badge) => {
        const badgeKey = getBadgeLookupKeys(badge).find((key) => badgeComponents[key]);
        const Badge = badgeKey ? badgeComponents[badgeKey] : null;
        const subscriberImage = getSubscriberBadgeImage(subscriberBadges, badge);

        return (
          <ChatBadge
            key={`${badge.type}-${badge.text}`}
            label={badge.text}
            tooltip={getTextBadgeTooltip(badge)}
            imageUrl={subscriberImage}
          >
            {Badge ? <Badge width={14} height={14} badge={badge} /> : null}
          </ChatBadge>
        );
      })}
      {sevenTvBadge && (
        <ChatBadge
          label={sevenTvBadge.name}
          tooltip={sevenTvBadge.tooltip || sevenTvBadge.name}
          imageUrl={`https://cdn.7tv.app/badge/${sevenTvBadge.id}/1x.webp`}
          imageSet={`https://cdn.7tv.app/badge/${sevenTvBadge.id}/2x.webp 2x, https://cdn.7tv.app/badge/${sevenTvBadge.id}/3x.webp 3x`}
        />
      )}
    </span>
  );
}

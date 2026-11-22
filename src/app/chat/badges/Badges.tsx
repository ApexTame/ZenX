import { createContext, memo, useContext, useMemo } from 'react';
import type { ComponentType, ReactNode } from 'react';
import {
  getBadgeImageUrl,
  getBadgeKeyFromPath,
  getBadgeLookupKeys,
  getBadgeOrder,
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
import type { SevenTvBadge } from '~/types/Seventv';
import { ChatBadge } from '~/app/chat/badges/ChatBadge';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { useSevenTvCosmetics } from '~/composables/useSeventvCosmetics';
import { getChatFeature } from '~/store/chatFeatures';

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
  sevenTvBadge?: SevenTvBadge | null;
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

export const Badges = memo(function Badges({
  sender,
  sevenTvBadge: sevenTvBadgeProp,
}: BadgesProps): React.JSX.Element | null {
  const subscriberBadges = useContext(SubscriberBadges);
  const display = useOptionalChatDisplay();
  const showAllBadges = display ? display.allBadges : getChatFeature('allBadges');
  const showSevenTvBadges =
    sevenTvBadgeProp === undefined && (display ? display.sevenTvBadges : getChatFeature('sevenTvBadges'));
  const badgesV2 = sender.identity.badges_v2;
  const textBadgeList = sender.identity.badges;

  const badges = useMemo(() => {
    const imageBadges = getDisplayedImageBadges(badgesV2 ?? [], showAllBadges);
    const imageBadgeKeys = getImageBadgeKeys(imageBadges);
    const textBadges = (textBadgeList ?? []).filter(
      (badge) =>
        !getBadgeLookupKeys(badge).some((key) => imageBadgeKeys.has(key)) ||
        (getBadgeLookupKeys(badge).includes('subscriber') && imageBadges.some(isSubscriberLevelBadge)),
    );
    const level = getLevelBadgeCount(textBadgeList ?? []);
    return [
      ...imageBadges.map((badge) => ({
        badge: { type: badge.badge_type, text: badge.name },
        tooltip: getImageBadgeTooltip(badge, level),
        imageUrl: getBadgeImageUrl(badge.image_url),
      })),
      ...textBadges.map((badge) => ({
        badge,
        tooltip: getTextBadgeTooltip(badge),
        imageUrl: getSubscriberBadgeImage(subscriberBadges, badge),
      })),
    ].sort((a, b) => getBadgeOrder(a.badge) - getBadgeOrder(b.badge));
  }, [badgesV2, showAllBadges, subscriberBadges, textBadgeList]);

  const fetchedSevenTvBadge = useSevenTvCosmetics(sender.id, showSevenTvBadges)?.badge ?? null;
  const sevenTvBadge = sevenTvBadgeProp !== undefined ? sevenTvBadgeProp : fetchedSevenTvBadge;

  if (!badges.length && !sevenTvBadge) return null;

  return (
    <span className="zenx-chat-user-badge-list">
      {badges.map(({ badge, tooltip, imageUrl }) => {
        const badgeKey = getBadgeLookupKeys(badge).find((key) => badgeComponents[key]);
        const Badge = badgeKey ? badgeComponents[badgeKey] : null;

        return (
          <ChatBadge key={`${badge.type}-${badge.text}`} label={badge.text} tooltip={tooltip} imageUrl={imageUrl}>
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
});

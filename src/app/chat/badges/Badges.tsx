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
import type { BadgeComponentProps } from '~/types/icons';
import type { SubscriberBadge } from '~/types/channel';
import type { KickChatSender } from '~/types/chat';
import type { SevenTvBadge } from '~/types/seventv';
import { ChatBadge } from '~/app/chat/badges/ChatBadge';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { useToggleSetting } from '~/composables/useModuleSetting';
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
  sevenTvBadge?: SevenTvBadge | null;
}

interface SubscriberBadgeProviderProps {
  badges: SubscriberBadge[];
  children: ReactNode;
  includeSprites?: boolean;
}

export function SubscriberBadgeProvider({
  badges,
  children,
  includeSprites = true,
}: SubscriberBadgeProviderProps): React.JSX.Element {
  return (
    <SubscriberBadges value={badges}>
      {includeSprites && badgeSprites.map(({ key, Sprite }) => <Sprite key={key} />)}
      {children}
    </SubscriberBadges>
  );
}

interface BadgesViewProps {
  sender: KickChatSender;
  showAllBadges: boolean;
  sevenTvBadge: SevenTvBadge | null;
}

function BadgesView({ sender, showAllBadges, sevenTvBadge }: BadgesViewProps): React.JSX.Element | null {
  const subscriberBadges = useContext(SubscriberBadges);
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
}

function BadgesWithFetchedSevenTv({
  sender,
  showAllBadges,
  sevenTvBadgesEnabled,
}: {
  sender: KickChatSender;
  showAllBadges: boolean;
  sevenTvBadgesEnabled: boolean;
}): React.JSX.Element | null {
  const sevenTvBadge = useSevenTvCosmetics(sender.id, sevenTvBadgesEnabled)?.badge ?? null;
  return <BadgesView sender={sender} showAllBadges={showAllBadges} sevenTvBadge={sevenTvBadge} />;
}

function StandaloneBadges({ sender, sevenTvBadge }: BadgesProps): React.JSX.Element | null {
  const showAllBadges = useToggleSetting('badge-display');
  const sevenTvBadgesEnabled = useToggleSetting(sevenTvBadge === undefined ? 'seven-tv-badges' : undefined, true);
  if (sevenTvBadge !== undefined) {
    return <BadgesView sender={sender} showAllBadges={showAllBadges} sevenTvBadge={sevenTvBadge} />;
  }
  return (
    <BadgesWithFetchedSevenTv
      sender={sender}
      showAllBadges={showAllBadges}
      sevenTvBadgesEnabled={sevenTvBadgesEnabled}
    />
  );
}

export const Badges = memo(function Badges({ sender, sevenTvBadge }: BadgesProps): React.JSX.Element | null {
  const display = useOptionalChatDisplay();
  if (!display) return <StandaloneBadges sender={sender} sevenTvBadge={sevenTvBadge} />;
  if (sevenTvBadge !== undefined) {
    return <BadgesView sender={sender} showAllBadges={display.showAllBadges} sevenTvBadge={sevenTvBadge} />;
  }
  return (
    <BadgesWithFetchedSevenTv
      sender={sender}
      showAllBadges={display.showAllBadges}
      sevenTvBadgesEnabled={display.sevenTvBadges}
    />
  );
});

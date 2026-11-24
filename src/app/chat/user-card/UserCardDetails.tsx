import CalendarIcon from '~/assets/Icons/ChatIcons/CalendarIcon';
import HeartIcon from '~/assets/Icons/ChatIcons/HeartIcon';
import StarIcon from '~/assets/Icons/ChatIcons/StarIcon';
import {
  formatUserCardDate,
  formatUserCardDateTime,
  formatUserCardFullDateTime,
  getSubscriptionText,
} from '~/app/chat/user-card/userCardModel';
import type { UserCardProfile } from '~/types/user';

interface UserCardDetailsProps {
  profile: UserCardProfile;
}

export function UserCardDetails({ profile }: UserCardDetailsProps): React.JSX.Element {
  const joinedText = profile.accountCreatedAt ? formatUserCardDate(profile.accountCreatedAt) : '';
  const followedText = profile.followedAt ? formatUserCardDateTime(profile.followedAt) : '';
  const subscriptionText = getSubscriptionText(profile);

  return (
    <div className="zenx-user-card-details">
      {joinedText && (
        <span title={profile.accountCreatedAt ? formatUserCardFullDateTime(profile.accountCreatedAt) : undefined}>
          <CalendarIcon /> Joined {joinedText}
        </span>
      )}
      {followedText && (
        <span title={profile.followedAt ? formatUserCardFullDateTime(profile.followedAt) : undefined}>
          <HeartIcon /> Following since {followedText}
        </span>
      )}
      {subscriptionText && (
        <span>
          <StarIcon />
          {subscriptionText}
        </span>
      )}
    </div>
  );
}

import CalendarIcon from '~/assets/Icons/ChatIcons/CalendarIcon';
import HeartIcon from '~/assets/Icons/ChatIcons/HeartIcon';
import StarIcon from '~/assets/Icons/ChatIcons/StarIcon';
import { formatUserCardDate, getSubscriptionText } from '~/app/chat/user-card/userCardModel';
import type { UserCardProfile } from '~/types/user';

interface UserCardDetailsProps {
  profile: UserCardProfile;
}

export function UserCardDetails({ profile }: UserCardDetailsProps): React.JSX.Element {
  const subscriptionText = getSubscriptionText(profile);

  return (
    <div className="zenx-user-card-details">
      {profile.accountCreatedAt && (
        <span>
          <CalendarIcon /> Joined {formatUserCardDate(profile.accountCreatedAt)}
        </span>
      )}
      {profile.followedAt && (
        <span>
          <HeartIcon /> Following since {formatUserCardDate(profile.followedAt)}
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

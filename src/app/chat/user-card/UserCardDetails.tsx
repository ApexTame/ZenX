import { CalendarDays, Heart, Star } from 'lucide-react';
import { formatUserCardDate, getSubscriptionText } from '~/common/userCard';
import type { UserCardProfile } from '~/types/userCard';

interface UserCardDetailsProps {
  profile: UserCardProfile;
}

export function UserCardDetails({ profile }: UserCardDetailsProps): React.JSX.Element {
  const subscriptionText = getSubscriptionText(profile);

  return (
    <div className="zenx-user-card-details">
      {profile.accountCreatedAt && (
        <span>
          <CalendarDays /> Account created {formatUserCardDate(profile.accountCreatedAt)}
        </span>
      )}
      {profile.followedAt && (
        <span>
          <Heart /> Following since {formatUserCardDate(profile.followedAt)}
        </span>
      )}
      {subscriptionText && (
        <span>
          <Star />
          {subscriptionText}
        </span>
      )}
    </div>
  );
}

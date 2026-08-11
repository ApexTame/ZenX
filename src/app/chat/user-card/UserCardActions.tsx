import { Gift, LoaderCircle } from 'lucide-react';
import XIcon from '~/assets/Icons/global/XIcon';
import { Badge as ModeratorBadge } from '~/assets/Icons/Kick/Badges/ModeratorBadge';
import { Badge as OgBadge } from '~/assets/Icons/Kick/Badges/OGBadge';
import { Badge as VipBadge } from '~/assets/Icons/Kick/Badges/VipBadge';
import type { KickChatSender } from '~/types/chat';
import type { UserCardRole, UserCardRoles } from '~/types/userCard';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { openGiftSubscription } from '~/lib/userGift';

interface UserCardActionsProps {
  sender: KickChatSender;
  canManageRoles: boolean;
  roles: UserCardRoles;
  busyRole: UserCardRole | null;
  onToggleRole: (role: UserCardRole) => void;
  onClose: () => void;
}

const roleButtons: Array<{
  role: UserCardRole;
  addLabel: string;
  removeLabel: string;
  icon: React.JSX.Element;
}> = [
  {
    role: 'moderator',
    addLabel: 'Mod the user',
    removeLabel: 'Unmod the user',
    icon: <ModeratorBadge width={16} height={16} />,
  },
  { role: 'vip', addLabel: 'VIP the user', removeLabel: 'Un-VIP the user', icon: <VipBadge width={16} height={16} /> },
  {
    role: 'og',
    addLabel: 'OG the user',
    removeLabel: 'Remove OG from the user',
    icon: <OgBadge width={16} height={16} />,
  },
];

export function UserCardActions({
  sender,
  canManageRoles,
  roles,
  busyRole,
  onToggleRole,
  onClose,
}: UserCardActionsProps): React.JSX.Element {
  const openGiftShop = (): void => {
    openGiftSubscription(sender.username);
    onClose();
  };

  return (
    <div className="zenx-user-card-button-container">
      <Tooltip content="Gift a sub" variant="chat" placement="bottom">
        <button className="zenx-user-card-button gift" aria-label="Gift a sub" onClick={openGiftShop}>
          <Gift />
        </button>
      </Tooltip>
      {canManageRoles &&
        roleButtons.map(({ role, addLabel, removeLabel, icon }) => {
          const active = roles[role];
          const label = active ? removeLabel : addLabel;
          return (
            <Tooltip key={role} content={label} variant="chat" placement="bottom">
              <button
                className={active ? 'zenx-user-card-button role active' : 'zenx-user-card-button role'}
                aria-label={label}
                disabled={busyRole !== null}
                onClick={() => onToggleRole(role)}
              >
                {busyRole === role ? <LoaderCircle className="spin" /> : icon}
              </button>
            </Tooltip>
          );
        })}
      <button className="zenx-user-card-button close" aria-label="Close user card" onClick={onClose}>
        <XIcon />
      </button>
    </div>
  );
}

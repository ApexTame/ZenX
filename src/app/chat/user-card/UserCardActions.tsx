import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import GiftIcon from '~/assets/Icons/ChatIcons/GiftIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import { Badge as ModeratorBadge } from '~/assets/Icons/Kick/Badges/ModeratorBadge';
import { Badge as OgBadge } from '~/assets/Icons/Kick/Badges/OGBadge';
import { Badge as VipBadge } from '~/assets/Icons/Kick/Badges/VipBadge';
import type { UserCardRole, UserCardRoles } from '~/types/user';
import { Tooltip } from '~/UI/Tooltip';

interface UserCardActionsProps {
  canGift: boolean;
  canManageRoles: boolean;
  giftLabel: string;
  roles: UserCardRoles;
  busyRole: UserCardRole | null;
  onGift: () => void;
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
  canGift,
  canManageRoles,
  giftLabel,
  roles,
  busyRole,
  onGift,
  onToggleRole,
  onClose,
}: UserCardActionsProps): React.JSX.Element {
  return (
    <div className="zenx-user-card-button-container">
      {canGift && (
        <Tooltip content={giftLabel} variant="chat" placement="bottom">
          <button className="zenx-user-card-button" aria-label={giftLabel} onClick={onGift}>
            <GiftIcon />
          </button>
        </Tooltip>
      )}
      {canManageRoles &&
        roleButtons.map(({ role, addLabel, removeLabel, icon }) => {
          const active = roles[role];
          const label = active ? removeLabel : addLabel;
          return (
            <Tooltip key={role} content={label} variant="chat" placement="bottom">
              <button
                className="zenx-user-card-button"
                data-role=""
                data-active={active || undefined}
                aria-label={label}
                disabled={busyRole !== null}
                onClick={() => onToggleRole(role)}
              >
                {busyRole === role ? <LoadingIcon className="spin" /> : icon}
              </button>
            </Tooltip>
          );
        })}
      <button className="zenx-user-card-button" data-close="" aria-label="Close user card" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

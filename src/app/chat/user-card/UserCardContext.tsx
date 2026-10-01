import { createContext, useContext } from 'react';
import type { UserCardRequest } from '~/types/user';

interface UserCardContextValue {
  request: UserCardRequest;
  channelSlug: string;
  channelId: number | null;
  chatroomId: number | null;
  currentUserId: number | null;
  subscriptionEnabled: boolean;
  canViewHistory: boolean;
  canManage: boolean;
  canManageRoles: boolean;
  onClose: () => void;
}

export const UserCardContext = createContext<UserCardContextValue | null>(null);

export function useUserCardContext(): UserCardContextValue {
  const context = useContext(UserCardContext);
  if (!context) throw new Error('User card content must be rendered inside UserCard.');
  return context;
}

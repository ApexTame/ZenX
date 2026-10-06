import { createContext, useContext } from 'react';
import type { UserCardRequest } from '~/types/user';
import type { useUserCardHistory } from '~/composables/useUserCardHistory';

interface UserCardContextValue {
  request: UserCardRequest;
  history: ReturnType<typeof useUserCardHistory>;
  channelSlug: string;
  channelId: number | null;
  chatroomId: number | null;
  currentUserId: number | null;
  subscriptionEnabled: boolean;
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

import { createContext, useContext } from 'react';
import type { useUserCard } from '~/app/chat/user-card/useUserCard';

type UserCardContextValue = Omit<ReturnType<typeof useUserCard>, 'position'>;

export const UserCardContext = createContext<UserCardContextValue | null>(null);

export function useUserCardContext(): UserCardContextValue {
  const context = useContext(UserCardContext);
  if (!context) throw new Error('User card content must be rendered inside UserCard.');
  return context;
}

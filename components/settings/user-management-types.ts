import { UserAccessStatus, UserRole } from '@/context/auth-context';

export type ManagedUser = {
  user_id: string | null;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: UserAccessStatus;
  note: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
};

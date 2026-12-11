import { ManagedUser } from '@/components/settings/user-management-types';
import { ROLE_RANK, UserAccessStatus, UserRole } from '@/context/auth-context';

export type UserStatusFilter = 'all' | UserAccessStatus;

export type UserStatusCounts = {
  all: number;
  pending: number;
  approved: number;
  banned: number;
};

export function getUserInitials(name?: string | null, email?: string): string {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function getUserStatusBadgeStyle(status: UserAccessStatus): {
  label: string;
  bg: string;
  text: string;
} {
  if (status === 'approved') {
    return { label: 'Approved', bg: 'bg-emerald-500/15', text: 'text-emerald-500' };
  }
  if (status === 'banned') {
    return { label: 'Banned', bg: 'bg-destructive/15', text: 'text-destructive' };
  }
  return { label: 'Pending', bg: 'bg-amber-500/15', text: 'text-amber-500' };
}

export function getRoleBadgeStyle(role: UserRole): { bg: string; text: string } {
  switch (role) {
    case 'owner':
      return {
        bg: 'bg-purple-500/15 dark:bg-purple-500/20',
        text: 'text-purple-600 dark:text-purple-400',
      };
    case 'developer':
      return {
        bg: 'bg-sky-500/15 dark:bg-sky-500/20',
        text: 'text-sky-600 dark:text-sky-400',
      };
    case 'admin':
      return { bg: 'bg-emerald-500/15', text: 'text-emerald-500' };
    default:
      return { bg: 'bg-secondary', text: 'text-secondary-foreground' };
  }
}

export function canModifyTargetUser(
  callerRole: UserRole | null,
  targetUser: Pick<ManagedUser, 'role' | 'status'>,
  isSelf: boolean
): boolean {
  if (isSelf) return false;
  const callerRank = callerRole ? ROLE_RANK[callerRole] : 0;
  const targetRank = targetUser.role ? ROLE_RANK[targetUser.role] : 0;
  return (
    callerRole === 'owner' ||
    (targetUser.status === 'pending' && callerRank >= 2) ||
    callerRank > targetRank
  );
}

export function canAssignRole(
  callerRole: UserRole | null,
  candidateRole: UserRole
): boolean {
  if (candidateRole === 'owner') return callerRole === 'owner';
  if (callerRole === 'owner') return true;
  const callerRank = callerRole ? ROLE_RANK[callerRole] : 0;
  return ROLE_RANK[candidateRole] <= callerRank;
}

export function countUsersByStatus(users: ManagedUser[]): UserStatusCounts {
  let pending = 0;
  let approved = 0;
  let banned = 0;
  for (const u of users) {
    if (u.status === 'pending') pending += 1;
    else if (u.status === 'approved') approved += 1;
    else if (u.status === 'banned') banned += 1;
  }
  return { all: users.length, pending, approved, banned };
}

export function filterManagedUsers(
  users: ManagedUser[],
  searchQuery: string,
  statusFilter: UserStatusFilter
): ManagedUser[] {
  const q = searchQuery.trim().toLowerCase();
  return users.filter((u) => {
    if (statusFilter !== 'all' && u.status !== statusFilter) return false;
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.full_name?.toLowerCase().includes(q) ?? false) ||
      u.role.toLowerCase().includes(q) ||
      (u.note?.toLowerCase().includes(q) ?? false)
    );
  });
}

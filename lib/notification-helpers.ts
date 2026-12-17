import { UserRole } from '@/context/auth-context';
import { UserStatusFilter } from '@/lib/user-helpers';

export type AppVariant = 'development' | 'alpha' | 'production';
export type NotificationEventType =
  | 'new_user_signup'
  | 'user_approved'
  | 'user_role_changed'
  | 'user_unapproved'
  | 'user_banned'
  | 'user_unbanned'
  | 'user_deleted'
  | 'note_collaborator_invited';

export const PUSH_TOKEN_STORAGE_KEY = '@price-checker/expo-push-token';

export const NOTIFICATION_CHANNELS = {
  adminAlerts: 'admin-alerts',
  accountUpdates: 'account-updates',
  listInvites: 'list-invites',
} as const;

export type ParsedNotificationAction = {
  eventType?: NotificationEventType;
  route: '/(tabs)/settings/users' | '/(tabs)/settings' | '/(tabs)/notes' | null;
  filter?: UserStatusFilter;
  view?: 'invites';
  noteId?: string;
  shouldRefreshApproval: boolean;
  revocationReason?: 'banned' | 'deleted';
  email?: string;
  role?: UserRole;
  previousRole?: UserRole;
  nextStatus?: 'approved' | 'pending';
};

const VALID_ROLES = new Set<UserRole>(['owner', 'developer', 'admin', 'editor']);
const VALID_FILTERS = new Set<UserStatusFilter>(['all', 'pending', 'approved', 'banned']);
const VALID_EVENT_TYPES = new Set<NotificationEventType>([
  'new_user_signup',
  'user_approved',
  'user_role_changed',
  'user_unapproved',
  'user_banned',
  'user_unbanned',
  'user_deleted',
  'note_collaborator_invited',
]);
const ACCOUNT_EVENT_TYPES = new Set<NotificationEventType>([
  'user_approved',
  'user_role_changed',
  'user_unapproved',
  'user_banned',
  'user_unbanned',
  'user_deleted',
]);
const REFRESH_EVENT_TYPES = new Set<NotificationEventType>([
  'user_approved',
  'user_role_changed',
  'user_unapproved',
  'user_unbanned',
]);

export function resolveAppVariant(rawVariant?: unknown): AppVariant {
  if (rawVariant === 'development' || rawVariant === 'alpha' || rawVariant === 'production') {
    return rawVariant;
  }
  return __DEV__ ? 'development' : 'production';
}

export function resolveExpoProjectId(
  expoConfigExtra?: Record<string, unknown> | null,
  easConfigProjectId?: string | null
): string | null {
  const extraEas = expoConfigExtra?.eas as { projectId?: unknown } | undefined;
  if (typeof extraEas?.projectId === 'string' && extraEas.projectId.trim()) {
    return extraEas.projectId.trim();
  }
  if (typeof easConfigProjectId === 'string' && easConfigProjectId.trim()) {
    return easConfigProjectId.trim();
  }
  return null;
}

export function parseNotificationData(
  rawData?: Record<string, unknown> | null
): ParsedNotificationAction {
  if (!rawData || typeof rawData !== 'object') {
    return { route: null, shouldRefreshApproval: false };
  }

  const rawEventType =
    typeof rawData.eventType === 'string' ? (rawData.eventType as NotificationEventType) : undefined;
  const eventType =
    rawEventType && VALID_EVENT_TYPES.has(rawEventType) ? rawEventType : undefined;

  const rawRoute = typeof rawData.route === 'string' ? rawData.route : null;
  const route: ParsedNotificationAction['route'] =
    rawRoute === '/(tabs)/settings/users' ||
    rawRoute === '/(tabs)/settings' ||
    rawRoute === '/(tabs)/notes'
      ? rawRoute
      : eventType === 'new_user_signup'
        ? '/(tabs)/settings/users'
        : eventType === 'note_collaborator_invited'
          ? '/(tabs)/notes'
          : eventType && ACCOUNT_EVENT_TYPES.has(eventType)
            ? '/(tabs)/settings'
            : null;

  const view: ParsedNotificationAction['view'] =
    rawData.view === 'invites' || eventType === 'note_collaborator_invited' ? 'invites' : undefined;

  const noteId =
    typeof rawData.noteId === 'string' && rawData.noteId.trim() ? rawData.noteId.trim() : undefined;

  const rawFilter = typeof rawData.filter === 'string' ? (rawData.filter as UserStatusFilter) : undefined;
  const filter = rawFilter && VALID_FILTERS.has(rawFilter) ? rawFilter : undefined;

  const rawRole = typeof rawData.role === 'string' ? (rawData.role as UserRole) : undefined;
  const role = rawRole && VALID_ROLES.has(rawRole) ? rawRole : undefined;

  const rawPreviousRole =
    typeof rawData.previousRole === 'string' ? (rawData.previousRole as UserRole) : undefined;
  const previousRole =
    rawPreviousRole && VALID_ROLES.has(rawPreviousRole) ? rawPreviousRole : undefined;

  const nextStatus =
    rawData.nextStatus === 'approved' || rawData.nextStatus === 'pending'
      ? rawData.nextStatus
      : undefined;

  const email = typeof rawData.email === 'string' && rawData.email.trim()
    ? rawData.email.trim().toLowerCase()
    : undefined;

  const revocationReason: ParsedNotificationAction['revocationReason'] =
    rawData.action === 'revoke_banned' || eventType === 'user_banned'
      ? 'banned'
      : rawData.action === 'revoke_deleted' || eventType === 'user_deleted'
        ? 'deleted'
        : undefined;

  const shouldRefreshApproval =
    !revocationReason &&
    (rawData.action === 'refresh_approval' ||
      (eventType !== undefined && REFRESH_EVENT_TYPES.has(eventType)));

  return {
    eventType,
    route,
    filter,
    view,
    noteId,
    shouldRefreshApproval,
    revocationReason,
    email,
    role,
    previousRole,
    nextStatus,
  };
}

import { UserRole } from '@/context/auth-context';
import { UserStatusFilter } from '@/lib/user-helpers';

export type AppVariant = 'development' | 'alpha' | 'production';
export type NotificationEventType = 'new_user_signup' | 'user_approved';

export const PUSH_TOKEN_STORAGE_KEY = '@price-checker/expo-push-token';

export const NOTIFICATION_CHANNELS = {
  adminAlerts: 'admin-alerts',
  accountUpdates: 'account-updates',
} as const;

export type ParsedNotificationAction = {
  eventType?: NotificationEventType;
  route: '/(tabs)/settings/users' | '/(tabs)/settings' | null;
  filter?: UserStatusFilter;
  shouldRefreshApproval: boolean;
  email?: string;
  role?: UserRole;
};

const VALID_ROLES = new Set<UserRole>(['owner', 'developer', 'admin', 'editor']);
const VALID_FILTERS = new Set<UserStatusFilter>(['all', 'pending', 'approved', 'banned']);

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

  const eventType =
    rawData.eventType === 'new_user_signup' || rawData.eventType === 'user_approved'
      ? rawData.eventType
      : undefined;

  const rawRoute = typeof rawData.route === 'string' ? rawData.route : null;
  const route: ParsedNotificationAction['route'] =
    rawRoute === '/(tabs)/settings/users' || rawRoute === '/(tabs)/settings'
      ? rawRoute
      : eventType === 'new_user_signup'
        ? '/(tabs)/settings/users'
        : eventType === 'user_approved'
          ? '/(tabs)/settings'
          : null;

  const rawFilter = typeof rawData.filter === 'string' ? (rawData.filter as UserStatusFilter) : undefined;
  const filter = rawFilter && VALID_FILTERS.has(rawFilter) ? rawFilter : undefined;

  const rawRole = typeof rawData.role === 'string' ? (rawData.role as UserRole) : undefined;
  const role = rawRole && VALID_ROLES.has(rawRole) ? rawRole : undefined;

  const email = typeof rawData.email === 'string' && rawData.email.trim()
    ? rawData.email.trim().toLowerCase()
    : undefined;

  const shouldRefreshApproval =
    rawData.action === 'refresh_approval' || eventType === 'user_approved';

  return {
    eventType,
    route,
    filter,
    shouldRefreshApproval,
    email,
    role,
  };
}

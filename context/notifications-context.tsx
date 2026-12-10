import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { useAlertDialog } from '@/context/alert-dialog-context';
import { formatRoleLabel, useAuth, UserRole } from '@/context/auth-context';
import {
  PushPermissionStatus,
  usePushNotifications,
} from '@/hooks/use-push-notifications';
import {
  ParsedNotificationAction,
  PUSH_TOKEN_STORAGE_KEY,
  resolveAppVariant,
} from '@/lib/notification-helpers';
import { supabase } from '@/utils/supabase';

type NotificationEventRow = {
  id?: string;
  event_type?: string;
  target_email?: string;
  target_name?: string | null;
  assigned_role?: UserRole | null;
};

type NotificationsContextValue = {
  pendingUsersCount: number;
  isLoadingPendingCount: boolean;
  lastSignupEventAt: string | null;
  expoPushToken: string | null;
  pushPermissionStatus: PushPermissionStatus;
  isRegisteringPush: boolean;
  pushRegistrationError: string | null;
  isPushEnabled: boolean;
  isUpdatingPushPreference: boolean;
  refreshPendingCount: () => Promise<void>;
  togglePushEnabled: (enabled: boolean) => Promise<void>;
  retryPushRegistration: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { showAlert } = useAlertDialog();
  const {
    user,
    accessStatus,
    isAuthenticated,
    isApproved,
    isBanned,
    canManageUsers,
    isLoading: isAuthLoading,
    isCheckingApproval,
    refreshApproval,
    registerBeforeSignOut,
  } = useAuth();

  const [pendingUsersCount, setPendingUsersCount] = useState(0);
  const [isLoadingPendingCount, setIsLoadingPendingCount] = useState(false);
  const [lastSignupEventAt, setLastSignupEventAt] = useState<string | null>(null);
  const [isPushEnabled, setIsPushEnabled] = useState(true);
  const [isUpdatingPushPreference, setIsUpdatingPushPreference] = useState(false);

  const lastSyncedKeyRef = useRef<string | null>(null);
  const currentTokenRef = useRef<string | null>(null);
  const handledApprovalIdsRef = useRef<Set<string>>(new Set());
  const hasNotifiedApprovalRef = useRef(false);

  const appVariant = resolveAppVariant(
    (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.appVariant
  );

  // Register push tokens only when signed in, not banned, access status is known,
  // and user is either waiting for approval or an approved Owner/Developer/Admin.
  const shouldRegisterPush =
    isAuthenticated &&
    !isAuthLoading &&
    !isCheckingApproval &&
    !isBanned &&
    accessStatus !== null &&
    (canManageUsers || !isApproved);

  const refreshPendingCount = useCallback(async () => {
    if (!canManageUsers) {
      setPendingUsersCount(0);
      return;
    }

    setIsLoadingPendingCount(true);
    try {
      const { data, error } = await supabase.rpc('count_pending_users');
      if (!error) {
        const count = typeof data === 'number' ? data : Number(data ?? 0);
        setPendingUsersCount(Number.isFinite(count) ? count : 0);
        return;
      }

      // Fallback if count_pending_users() has not been run yet
      const { data: usersData, error: fallbackError } = await supabase.rpc('admin_list_users');
      if (fallbackError) throw fallbackError;
      const count = ((usersData ?? []) as { status?: string }[]).filter(
        (u) => u.status === 'pending'
      ).length;
      setPendingUsersCount(count);
    } catch (error) {
      console.warn('[Notifications] Failed to refresh pending user count:', error);
    } finally {
      setIsLoadingPendingCount(false);
    }
  }, [canManageUsers]);

  const handleNotificationTapped = useCallback(
    (action: ParsedNotificationAction) => {
      if (action.shouldRefreshApproval) {
        void refreshApproval();
      }
      if (action.eventType === 'new_user_signup') {
        void refreshPendingCount();
        setLastSignupEventAt(new Date().toISOString());
      }

      if (!action.route) return;

      // Defer slightly so Expo Router's Stack is mounted on cold-start taps
      setTimeout(() => {
        try {
          if (action.route === '/(tabs)/settings/users') {
            router.push({
              pathname: '/(tabs)/settings/users',
              params: action.filter ? { filter: action.filter } : undefined,
            });
          } else if (action.route === '/(tabs)/settings') {
            router.push('/(tabs)/settings');
          }
        } catch (error) {
          console.warn('[Notifications] Navigation from notification tap failed:', error);
        }
      }, 150);
    },
    [refreshApproval, refreshPendingCount, router]
  );

  const handleNotificationReceived = useCallback(
    (action: ParsedNotificationAction) => {
      if (action.eventType === 'new_user_signup' && canManageUsers) {
        void refreshPendingCount();
        setLastSignupEventAt(new Date().toISOString());
      } else if (action.shouldRefreshApproval && isAuthenticated && !isApproved) {
        void refreshApproval();
      }
    },
    [canManageUsers, isAuthenticated, isApproved, refreshPendingCount, refreshApproval]
  );

  const {
    expoPushToken,
    permissionStatus: pushPermissionStatus,
    isRegistering: isRegisteringPush,
    registrationError: pushRegistrationError,
    registerForPushNotifications,
    clearLocalToken,
  } = usePushNotifications({
    shouldRegister: shouldRegisterPush,
    onNotificationTapped: handleNotificationTapped,
    onNotificationReceived: handleNotificationReceived,
  });

  useEffect(() => {
    currentTokenRef.current = expoPushToken;
  }, [expoPushToken]);

  // Sync device push token to Supabase whenever a qualifying user has a token
  useEffect(() => {
    if (!shouldRegisterPush || !expoPushToken || !user?.id) return;

    const syncKey = `${user.id}:${expoPushToken}`;
    if (lastSyncedKeyRef.current === syncKey) return;

    let isCancelled = false;

    void (async () => {
      try {
        const { data, error } = await supabase.rpc('upsert_my_push_token', {
          p_token: expoPushToken,
          p_platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'web' ? 'web' : 'android',
          p_app_variant: appVariant,
        });

        if (error) throw error;

        if (!isCancelled) {
          lastSyncedKeyRef.current = syncKey;
          setIsPushEnabled(typeof data === 'boolean' ? data : true);
          await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, expoPushToken);
        }
      } catch (error) {
        console.warn('[Notifications] Failed to save push token to Supabase:', error);
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [shouldRegisterPush, expoPushToken, user?.id, appVariant]);

  // Unregister device token BEFORE sign-out or switching Google accounts
  useEffect(() => {
    return registerBeforeSignOut(async () => {
      try {
        const cachedToken =
          currentTokenRef.current ?? (await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY));

        if (cachedToken) {
          await supabase.rpc('delete_my_push_token', { p_token: cachedToken });
        }
      } catch (error) {
        console.warn('[Notifications] Failed to remove push token before sign-out:', error);
      } finally {
        lastSyncedKeyRef.current = null;
        currentTokenRef.current = null;
        clearLocalToken();
        setIsPushEnabled(true);
        await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY).catch(() => {});
      }
    });
  }, [registerBeforeSignOut, clearLocalToken]);

  // Reset manager state when signed out or no longer a manager
  useEffect(() => {
    if (!isAuthenticated) {
      lastSyncedKeyRef.current = null;
      setPendingUsersCount(0);
      setLastSignupEventAt(null);
      handledApprovalIdsRef.current.clear();
      hasNotifiedApprovalRef.current = false;
    }
  }, [isAuthenticated]);

  // Admin / Developer / Owner: load pending count + subscribe to live Realtime updates
  useEffect(() => {
    if (!canManageUsers || !user?.id) {
      setPendingUsersCount(0);
      return;
    }

    void refreshPendingCount();

    const channel = supabase
      .channel(`admin-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notification_events',
          filter: 'event_type=eq.new_user_signup',
        },
        () => {
          void refreshPendingCount();
          setLastSignupEventAt(new Date().toISOString());
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'approved_users',
        },
        () => {
          void refreshPendingCount();
          setLastSignupEventAt(new Date().toISOString());
        }
      )
      .subscribe();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshPendingCount();
      }
    });

    return () => {
      appStateSub.remove();
      void supabase.removeChannel(channel);
    };
  }, [canManageUsers, user?.id, refreshPendingCount]);

  // Pending user: listen in real time for approval and unlock immediately without manual refresh
  useEffect(() => {
    const userEmail = user?.email?.trim().toLowerCase();
    if (!isAuthenticated || isBanned || accessStatus !== 'pending' || !user?.id || !userEmail) {
      return;
    }

    hasNotifiedApprovalRef.current = false;

    const notifyApproved = (assignedRole?: UserRole | null) => {
      if (hasNotifiedApprovalRef.current) return;
      hasNotifiedApprovalRef.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const rolePhrase = assignedRole
        ? ` as ${formatRoleLabel(assignedRole)}`
        : '';
      showAlert({
        title: 'Account Approved!',
        description: `Your account has been approved${rolePhrase}. You can now add and edit products, stores, and prices.`,
      });
    };

    const channel = supabase
      .channel(`user-approval-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notification_events',
          filter: 'event_type=eq.user_approved',
        },
        (payload) => {
          const record = payload.new as NotificationEventRow | undefined;
          if (!record) return;
          if (record.target_email?.trim().toLowerCase() !== userEmail) return;
          if (record.id && handledApprovalIdsRef.current.has(record.id)) return;
          if (record.id) handledApprovalIdsRef.current.add(record.id);

          void (async () => {
            const approved = await refreshApproval();
            if (approved) {
              notifyApproved(record.assigned_role);
            }
          })();
        }
      )
      .subscribe();

    // Also re-check approval automatically when returning to the app (e.g. after reading email)
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void (async () => {
          const approved = await refreshApproval();
          if (approved) {
            notifyApproved();
          }
        })();
      }
    });

    return () => {
      appStateSub.remove();
      void supabase.removeChannel(channel);
    };
  }, [isAuthenticated, isBanned, accessStatus, user?.id, user?.email, refreshApproval, showAlert]);

  const togglePushEnabled = useCallback(
    async (nextEnabled: boolean) => {
      if (isUpdatingPushPreference) return;
      setIsUpdatingPushPreference(true);

      const previousEnabled = isPushEnabled;
      setIsPushEnabled(nextEnabled);

      try {
        let token = currentTokenRef.current ?? (await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY));

        if (!token && nextEnabled) {
          token = await registerForPushNotifications();
        }

        if (!token) {
          setIsPushEnabled(previousEnabled);
          showAlert({
            title: 'Notifications Unavailable',
            description:
              pushPermissionStatus === 'denied'
                ? 'Notification permission is disabled in your device settings. Enable notifications for Price Checker and try again.'
                : 'Push notifications require a physical device with an updated development or alpha build.',
          });
          return;
        }

        if (user?.id && lastSyncedKeyRef.current !== `${user.id}:${token}`) {
          const { error: upsertError } = await supabase.rpc('upsert_my_push_token', {
            p_token: token,
            p_platform:
              Platform.OS === 'ios' ? 'ios' : Platform.OS === 'web' ? 'web' : 'android',
            p_app_variant: appVariant,
          });
          if (upsertError) throw upsertError;
          lastSyncedKeyRef.current = `${user.id}:${token}`;
          await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token);
        }

        const { data, error } = await supabase.rpc('set_my_push_enabled', {
          p_token: token,
          p_enabled: nextEnabled,
        });

        if (error) throw error;

        setIsPushEnabled(typeof data === 'boolean' ? data : nextEnabled);
        Haptics.selectionAsync();
      } catch (error) {
        setIsPushEnabled(previousEnabled);
        console.warn('[Notifications] Failed to update push preference:', error);
        showAlert({
          title: 'Update Failed',
          description:
            error instanceof Error
              ? error.message
              : 'Could not update notification preferences. Please try again.',
          destructive: true,
        });
      } finally {
        setIsUpdatingPushPreference(false);
      }
    },
    [
      isUpdatingPushPreference,
      isPushEnabled,
      pushPermissionStatus,
      registerForPushNotifications,
      showAlert,
      user?.id,
      appVariant,
    ]
  );

  const retryPushRegistration = useCallback(async () => {
    if (pushPermissionStatus === 'denied') {
      await Linking.openSettings();
      return;
    }
    await registerForPushNotifications();
  }, [pushPermissionStatus, registerForPushNotifications]);

  return (
    <NotificationsContext.Provider
      value={{
        pendingUsersCount,
        isLoadingPendingCount,
        lastSignupEventAt,
        expoPushToken,
        pushPermissionStatus,
        isRegisteringPush,
        pushRegistrationError,
        isPushEnabled,
        isUpdatingPushPreference,
        refreshPendingCount,
        togglePushEnabled,
        retryPushRegistration,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationsProvider');
  }
  return context;
}

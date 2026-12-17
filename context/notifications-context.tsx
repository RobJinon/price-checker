import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { type Href, useRouter } from 'expo-router';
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
  previous_role?: UserRole | null;
  metadata?: {
    next_status?: string;
  } | null;
};

type NotificationsContextValue = {
  pendingUsersCount: number;
  isLoadingPendingCount: boolean;
  lastSignupEventAt: string | null;
  lastNoteInviteEventAt: string | null;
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
    isBanned,
    canManageUsers,
    isLoading: isAuthLoading,
    isCheckingApproval,
    refreshApproval,
    handleAccountRevoked,
    registerBeforeSignOut,
  } = useAuth();

  const [pendingUsersCount, setPendingUsersCount] = useState(0);
  const [isLoadingPendingCount, setIsLoadingPendingCount] = useState(false);
  const [lastSignupEventAt, setLastSignupEventAt] = useState<string | null>(null);
  const [lastNoteInviteEventAt, setLastNoteInviteEventAt] = useState<string | null>(null);
  const [isPushEnabled, setIsPushEnabled] = useState(true);
  const [isUpdatingPushPreference, setIsUpdatingPushPreference] = useState(false);

  const lastSyncedKeyRef = useRef<string | null>(null);
  const currentTokenRef = useRef<string | null>(null);
  const clearLocalTokenRef = useRef<() => void>(() => {});
  const accessStatusRef = useRef(accessStatus);
  const handledEventIdsRef = useRef<Set<string>>(new Set());
  const hasNotifiedApprovalRef = useRef(false);

  useEffect(() => {
    accessStatusRef.current = accessStatus;
  }, [accessStatus]);

  const clearLocalPushState = useCallback(() => {
    lastSyncedKeyRef.current = null;
    currentTokenRef.current = null;
    clearLocalTokenRef.current();
    setIsPushEnabled(true);
    void AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY).catch(() => {});
  }, []);

  const appVariant = resolveAppVariant(
    (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.appVariant
  );

  // Register push tokens for all authenticated, non-banned users once access status is known
  // so every user receives account lifecycle alerts (approvals, role changes, moderation)
  // and managers also receive new-user signup alerts.
  const shouldRegisterPush =
    isAuthenticated &&
    !isAuthLoading &&
    !isCheckingApproval &&
    !isBanned &&
    accessStatus !== null;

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
      if (action.revocationReason === 'banned') {
        clearLocalPushState();
        void handleAccountRevoked('banned');
      } else if (action.revocationReason === 'deleted') {
        clearLocalPushState();
        void handleAccountRevoked('deleted', { showDeletedAlert: true });
      } else if (action.shouldRefreshApproval && isAuthenticated) {
        void refreshApproval();
      }

      if (action.eventType === 'new_user_signup') {
        void refreshPendingCount();
        setLastSignupEventAt(new Date().toISOString());
      } else if (action.eventType === 'note_collaborator_invited') {
        setLastNoteInviteEventAt(new Date().toISOString());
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
          } else if (action.route === '/(tabs)/notes') {
            router.push({
              pathname: '/(tabs)/notes',
              params: {
                ...(action.view ? { view: action.view } : {}),
                ...(action.noteId ? { noteId: action.noteId } : {}),
              },
            } as unknown as Href);
          }
        } catch (error) {
          console.warn('[Notifications] Navigation from notification tap failed:', error);
        }
      }, 150);
    },
    [
      clearLocalPushState,
      handleAccountRevoked,
      isAuthenticated,
      refreshApproval,
      refreshPendingCount,
      router,
    ]
  );

  const handleNotificationReceived = useCallback(
    (action: ParsedNotificationAction) => {
      if (action.eventType === 'new_user_signup' && canManageUsers) {
        void refreshPendingCount();
        setLastSignupEventAt(new Date().toISOString());
      } else if (action.eventType === 'note_collaborator_invited') {
        setLastNoteInviteEventAt(new Date().toISOString());
      } else if (action.revocationReason === 'banned' && isAuthenticated) {
        clearLocalPushState();
        void handleAccountRevoked('banned');
      } else if (action.revocationReason === 'deleted' && isAuthenticated) {
        clearLocalPushState();
        void handleAccountRevoked('deleted', { showDeletedAlert: true });
      } else if (action.shouldRefreshApproval && isAuthenticated) {
        void refreshApproval();
      }
    },
    [
      canManageUsers,
      clearLocalPushState,
      handleAccountRevoked,
      isAuthenticated,
      refreshPendingCount,
      refreshApproval,
    ]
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
    clearLocalTokenRef.current = clearLocalToken;
  }, [clearLocalToken]);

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

  // Reset manager & personal event state when signed out
  useEffect(() => {
    if (!isAuthenticated) {
      lastSyncedKeyRef.current = null;
      setPendingUsersCount(0);
      setLastSignupEventAt(null);
      setLastNoteInviteEventAt(null);
      handledEventIdsRef.current.clear();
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

  // All signed-in, non-banned users: listen in real time for personal account lifecycle updates
  // (approvals, role changes, unapprovals, bans, unbans, and deletions)
  useEffect(() => {
    const userEmail = user?.email?.trim().toLowerCase();
    if (!isAuthenticated || isBanned || !user?.id || !userEmail) {
      return;
    }

    const notifyApproved = (assignedRole?: UserRole | null) => {
      if (hasNotifiedApprovalRef.current) return;
      hasNotifiedApprovalRef.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const rolePhrase = assignedRole ? ` as ${formatRoleLabel(assignedRole)}` : '';
      showAlert({
        title: 'Account Approved!',
        description: `Your account has been approved${rolePhrase}. You can now add and edit products, stores, and prices.`,
      });
    };

    const channel = supabase
      .channel(`user-account-events-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notification_events',
        },
        (payload) => {
          const record = payload.new as NotificationEventRow | undefined;
          if (!record || !record.event_type || record.event_type === 'new_user_signup') return;
          if (record.target_email?.trim().toLowerCase() !== userEmail) return;
          if (record.id && handledEventIdsRef.current.has(record.id)) return;
          if (record.id) handledEventIdsRef.current.add(record.id);

          switch (record.event_type) {
            case 'user_approved':
              void (async () => {
                const approved = await refreshApproval();
                if (approved) {
                  notifyApproved(record.assigned_role);
                }
              })();
              break;

            case 'user_role_changed':
              void (async () => {
                await refreshApproval();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                const roleChangeCopy =
                  record.previous_role && record.assigned_role
                    ? `Your role has been updated from ${formatRoleLabel(record.previous_role)} to ${formatRoleLabel(record.assigned_role)} by an administrator.`
                    : record.assigned_role
                      ? `Your role has been updated to ${formatRoleLabel(record.assigned_role)} by an administrator.`
                      : 'Your account role has been updated by an administrator.';
                showAlert({
                  title: 'Role Updated',
                  description: roleChangeCopy,
                });
              })();
              break;

            case 'user_unapproved':
              void (async () => {
                hasNotifiedApprovalRef.current = false;
                await refreshApproval();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                showAlert({
                  title: 'Account Moved to Pending',
                  description:
                    'An administrator has moved your account back to Pending Approval. You can still scan barcodes, browse prices, and use your cart while waiting for re-approval.',
                });
              })();
              break;

            case 'user_banned':
              void (async () => {
                clearLocalPushState();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                await handleAccountRevoked('banned');
              })();
              break;

            case 'user_deleted':
              void (async () => {
                clearLocalPushState();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                await handleAccountRevoked('deleted', { showDeletedAlert: true });
              })();
              break;

            case 'user_unbanned':
              void (async () => {
                const approved = await refreshApproval();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                const isNowApproved = approved || record.metadata?.next_status === 'approved';
                const rolePhrase = record.assigned_role
                  ? ` as ${formatRoleLabel(record.assigned_role)}`
                  : '';
                showAlert({
                  title: isNowApproved ? 'Account Unbanned & Approved' : 'Account Unbanned',
                  description: isNowApproved
                    ? `Your account has been unbanned and approved${rolePhrase}.`
                    : 'Your account has been unbanned and moved to Pending Approval.',
                });
              })();
              break;

            case 'note_collaborator_invited':
              setLastNoteInviteEventAt(new Date().toISOString());
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              break;
          }
        }
      )
      .subscribe();

    // Re-check approval/role/ban/deletion status automatically when returning to the app
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void (async () => {
          const wasPending = accessStatusRef.current === 'pending';
          const approved = await refreshApproval();
          if (wasPending && approved) {
            notifyApproved();
          }
        })();
      }
    });

    return () => {
      appStateSub.remove();
      void supabase.removeChannel(channel);
    };
  }, [
    isAuthenticated,
    isBanned,
    user?.id,
    user?.email,
    refreshApproval,
    handleAccountRevoked,
    clearLocalPushState,
    showAlert,
  ]);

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
        lastNoteInviteEventAt,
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

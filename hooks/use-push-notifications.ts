import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  NOTIFICATION_CHANNELS,
  ParsedNotificationAction,
  parseNotificationData,
  resolveExpoProjectId,
} from '@/lib/notification-helpers';

export type PushPermissionStatus = 'undetermined' | 'granted' | 'denied' | 'unsupported';

// Show banners and play sound even when a notification arrives while the app is open
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await Promise.all([
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.adminAlerts, {
      name: 'New User Alerts',
      description: 'Notifications when a new user signs in to Price Checker',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#10b981',
    }),
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.accountUpdates, {
      name: 'Account Approvals',
      description: 'Notifications when your Price Checker account is approved',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#10b981',
    }),
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.listInvites, {
      name: 'List Collaboration Invites',
      description: 'Notifications when someone invites you to collaborate on a list or note',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#10b981',
    }),
  ]);
}

type UsePushNotificationsOptions = {
  shouldRegister: boolean;
  onNotificationTapped: (action: ParsedNotificationAction) => void;
  onNotificationReceived?: (action: ParsedNotificationAction) => void;
};

export function usePushNotifications({
  shouldRegister,
  onNotificationTapped,
  onNotificationReceived,
}: UsePushNotificationsOptions) {
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<PushPermissionStatus>(
    Platform.OS === 'web' ? 'unsupported' : 'undetermined'
  );
  const [isRegistering, setIsRegistering] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(null);

  const onTappedRef = useRef(onNotificationTapped);
  const onReceivedRef = useRef(onNotificationReceived);
  const handledResponseIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    onTappedRef.current = onNotificationTapped;
  }, [onNotificationTapped]);

  useEffect(() => {
    onReceivedRef.current = onNotificationReceived;
  }, [onNotificationReceived]);

  const registerForPushNotifications = useCallback(async (): Promise<string | null> => {
    if (Platform.OS === 'web' || !Device.isDevice) {
      setPermissionStatus('unsupported');
      setRegistrationError(
        Platform.OS === 'web'
          ? 'Push notifications are not supported on web.'
          : 'Push notifications require a physical device.'
      );
      return null;
    }

    setIsRegistering(true);
    setRegistrationError(null);

    try {
      // On Android 13+, at least one notification channel must exist before prompting
      await ensureAndroidChannels();

      const existing = await Notifications.getPermissionsAsync();
      let finalStatus = existing.status;

      if (finalStatus !== 'granted') {
        const requested = await Notifications.requestPermissionsAsync();
        finalStatus = requested.status;
      }

      if (finalStatus !== 'granted') {
        setPermissionStatus('denied');
        setExpoPushToken(null);
        return null;
      }

      setPermissionStatus('granted');

      const projectId = resolveExpoProjectId(
        Constants.expoConfig?.extra as Record<string, unknown> | null | undefined,
        Constants.easConfig?.projectId
      );

      if (!projectId) {
        const msg = 'Missing EAS projectId in app configuration.';
        console.warn('[Notifications]', msg);
        setRegistrationError(msg);
        return null;
      }

      const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
      const token = tokenResult.data?.trim() || null;
      setExpoPushToken(token);
      return token;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Could not register for push notifications.';
      console.warn('[Notifications] Push registration failed:', message);
      setRegistrationError(message);
      return null;
    } finally {
      setIsRegistering(false);
    }
  }, []);

  // Automatically register when the current user should receive push notifications
  useEffect(() => {
    if (!shouldRegister) return;
    void registerForPushNotifications();
  }, [shouldRegister, registerForPushNotifications]);

  // Foreground notification arrival, warm/background taps, and cold-start tap handling
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleResponse = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (handledResponseIdsRef.current.has(id)) return;
      handledResponseIdsRef.current.add(id);

      const rawData = response.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const action = parseNotificationData(rawData);
      onTappedRef.current(action);
      Notifications.clearLastNotificationResponse();
    };

    // Check if the app was cold-started by tapping a push notification
    const initialResponse = Notifications.getLastNotificationResponse();
    if (initialResponse) {
      handleResponse(initialResponse);
    }

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const rawData = notification.request.content.data as Record<string, unknown> | undefined;
      const action = parseNotificationData(rawData);
      onReceivedRef.current?.(action);
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener(handleResponse);

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, []);

  const clearLocalToken = useCallback(() => {
    setExpoPushToken(null);
  }, []);

  return {
    expoPushToken,
    permissionStatus,
    isRegistering,
    registrationError,
    registerForPushNotifications,
    clearLocalToken,
  };
}

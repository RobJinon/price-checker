import { Bell, BellOff, ExternalLink, RefreshCw } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { PushPermissionStatus } from '@/hooks/use-push-notifications';

export type NotificationSettingsCardProps = {
  permissionStatus: PushPermissionStatus;
  isRegistering: boolean;
  registrationError: string | null;
  isPushEnabled: boolean;
  isUpdating: boolean;
  onTogglePushEnabled: (enabled: boolean) => void;
  onRetryRegistration: () => void;
};

export function NotificationSettingsCard({
  permissionStatus,
  isRegistering,
  registrationError,
  isPushEnabled,
  isUpdating,
  onTogglePushEnabled,
  onRetryRegistration,
}: NotificationSettingsCardProps) {
  const { colors } = useAppTheme();
  const isUnsupported = permissionStatus === 'unsupported';
  const isDenied = permissionStatus === 'denied';
  const isActive = permissionStatus === 'granted' && isPushEnabled;

  const statusDescription = isUnsupported
    ? 'Push requires a physical mobile device. Email & in-app badges stay active.'
    : isDenied
      ? 'Notifications are blocked in device settings. Enable them to get new user alerts.'
      : isPushEnabled
        ? 'Get alerted on this device when new users sign up'
        : 'New user push alerts are muted on this device (emails stay active)';

  return (
    <View className="gap-3 rounded-xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-3">
        <View
          className={`h-10 w-10 items-center justify-center rounded-full ${
            isActive ? 'bg-primary/15' : 'bg-secondary'
          }`}
        >
          {isActive ? (
            <Bell size={18} color={colors.brandText} />
          ) : (
            <BellOff size={18} color={colors.mutedForeground} />
          )}
        </View>

        <View className="flex-1 gap-0.5 pr-2">
          <Text className="text-sm font-semibold text-card-foreground">
            New User Push Alerts
          </Text>
          <Text className="text-xs leading-4 text-muted-foreground">
            {statusDescription}
          </Text>
        </View>

        {isUpdating || isRegistering ? (
          <ActivityIndicator size="small" color={colors.brandText} />
        ) : (
          <Switch
            checked={isActive}
            disabled={isUnsupported || isDenied}
            onCheckedChange={onTogglePushEnabled}
            accessibilityLabel="Toggle new user push notifications"
          />
        )}
      </View>

      {isDenied && (
        <Button
          size="sm"
          variant="outline"
          onPress={onRetryRegistration}
          className="w-full flex-row items-center justify-center gap-2"
        >
          <ExternalLink size={14} color="#f59e0b" />
          <Text className="text-xs font-semibold">Open Device Settings</Text>
        </Button>
      )}

      {!isDenied && !isUnsupported && Boolean(registrationError) && (
        <View className="gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
          <Text className="text-xs leading-4 text-amber-500">
            {registrationError}
          </Text>
          <Button
            size="sm"
            variant="outline"
            disabled={isRegistering}
            onPress={onRetryRegistration}
            className="w-full flex-row items-center justify-center gap-2"
          >
            <RefreshCw size={13} color="#f59e0b" />
            <Text className="text-xs font-semibold">Retry Push Setup</Text>
          </Button>
        </View>
      )}
    </View>
  );
}

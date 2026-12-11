import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight, LogOut, Palette, Settings, Users } from 'lucide-react-native';
import { useCallback } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountCard } from '@/components/settings/account-card';
import { NotificationSettingsCard } from '@/components/settings/notification-settings-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useAuth } from '@/context/auth-context';
import { useNotifications } from '@/context/notifications-context';
import { useAppTheme } from '@/context/theme-context';
import { getThemePresetById } from '@/lib/theme-helpers';

export default function SettingsScreen() {
  const router = useRouter();
  const { showConfirm } = useAlertDialog();
  const {
    user,
    role,
    isAuthenticated,
    isApproved,
    isBanned,
    canEdit,
    canManageUsers,
    isLoading,
    isCheckingApproval,
    isSigningIn,
    signInWithGoogle,
    signOut,
    refreshApproval,
  } = useAuth();
  const {
    pendingUsersCount,
    pushPermissionStatus,
    isRegisteringPush,
    pushRegistrationError,
    isPushEnabled,
    isUpdatingPushPreference,
    refreshPendingCount,
    togglePushEnabled,
    retryPushRegistration,
  } = useNotifications();
  const { preferences, isMonochrome, accentHex, colors } = useAppTheme();

  const activeColorLabel =
    preferences.presetId === 'custom'
      ? `Custom (${accentHex.toUpperCase()})`
      : getThemePresetById(preferences.presetId).label;
  const activeModeLabel =
    preferences.mode === 'system'
      ? 'System'
      : preferences.mode === 'dark'
        ? 'Dark'
        : 'Light';
  const activeSurfaceLabel =
    preferences.surfaceStyle === 'amoled'
      ? 'AMOLED'
      : preferences.surfaceStyle === 'tinted'
        ? isMonochrome
          ? 'Tinted'
          : `Tinted (${preferences.tintIntensity}%)`
        : 'Neutral';

  useFocusEffect(
    useCallback(() => {
      if (!canManageUsers) return;
      void refreshPendingCount();
    }, [canManageUsers, refreshPendingCount])
  );

  const handleRefreshApproval = async () => {
    const approved = await refreshApproval();
    Haptics.notificationAsync(
      approved
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    );
  };

  const handleSignOut = () => {
    showConfirm({
      title: 'Sign Out',
      description:
        'Return to guest mode? You will still be able to scan barcodes, browse prices, and use your cart.',
      confirmLabel: 'Sign Out',
      destructive: true,
      onConfirm: signOut,
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {/* Header */}
      <View className="border-b border-border px-4 py-3">
        <Text className="text-xl font-bold text-foreground">Settings</Text>
        <Text className="text-xs text-muted-foreground">
          Account & app configuration
        </Text>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="flex-grow gap-4 p-4 pb-8"
        showsVerticalScrollIndicator={false}
      >
        <AccountCard
          user={user}
          role={role}
          isAuthenticated={isAuthenticated}
          isApproved={isApproved}
          isBanned={isBanned}
          canEdit={canEdit}
          canManageUsers={canManageUsers}
          isLoading={isLoading}
          isCheckingApproval={isCheckingApproval}
          isSigningIn={isSigningIn}
          onSignInOrSwitch={signInWithGoogle}
          onRefreshApproval={handleRefreshApproval}
        />

        {/* Administration Menu (Owner / Developer / Admin only) */}
        {canManageUsers && (
          <View className="gap-2">
            <Text className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Administration
            </Text>
            <Pressable
              onPress={() => router.push('/(tabs)/settings/users')}
              className="flex-row items-center gap-3 rounded-xl border border-border bg-card p-4 active:opacity-80"
            >
              <View className="h-10 w-10 items-center justify-center rounded-full bg-primary/15">
                <Users size={18} color={colors.brandText} />
              </View>

              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-semibold text-card-foreground">
                  User Management
                </Text>
                <Text className="text-xs text-muted-foreground">
                  Approve users, assign roles, ban or delete accounts
                </Text>
              </View>

              {pendingUsersCount > 0 && (
                <Badge className="bg-amber-500/15">
                  <Text className="text-xs font-bold text-amber-500">
                    {pendingUsersCount} pending
                  </Text>
                </Badge>
              )}

              <ChevronRight size={18} color="#71717a" />
            </Pressable>

            <NotificationSettingsCard
              permissionStatus={pushPermissionStatus}
              isRegistering={isRegisteringPush}
              registrationError={pushRegistrationError}
              isPushEnabled={isPushEnabled}
              isUpdating={isUpdatingPushPreference}
              onTogglePushEnabled={(enabled) => void togglePushEnabled(enabled)}
              onRetryRegistration={() => void retryPushRegistration()}
            />
          </View>
        )}

        {/* Preferences */}
        <View className="gap-2">
          <Text className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Preferences
          </Text>

          <Pressable
            onPress={() => router.push('/(tabs)/settings/theme')}
            className="flex-row items-center gap-3 rounded-xl border border-border bg-card p-4 active:opacity-80"
          >
            <View className="h-10 w-10 items-center justify-center rounded-full bg-primary/15">
              <Palette size={18} color={colors.brandText} />
            </View>

            <View className="flex-1 gap-0.5">
              <Text className="text-sm font-semibold text-card-foreground">
                Theme & Appearance
              </Text>
              <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                {activeColorLabel} • {activeModeLabel} • {activeSurfaceLabel}
              </Text>
            </View>

            <View
              style={{ backgroundColor: accentHex }}
              className="h-5 w-5 rounded-full border border-border"
            />
            <ChevronRight size={18} color={colors.mutedForeground} />
          </Pressable>

          <Card className="gap-2 py-5">
            <CardContent className="flex-row items-center gap-3 px-5">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-secondary">
                <Settings size={18} color={colors.mutedForeground} />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">
                  More Preferences Coming Soon
                </Text>
                <Text className="text-xs leading-5 text-muted-foreground">
                  Default currency and scanner behavior controls will live here.
                </Text>
              </View>
            </CardContent>
          </Card>
        </View>

        {/* Sign Out at bottom of page */}
        {isAuthenticated && user && (
          <View className="mt-auto pt-2">
            <Button
              variant="outline"
              disabled={isSigningIn}
              onPress={handleSignOut}
              className="w-full flex-row items-center justify-center gap-2"
            >
              <LogOut size={16} color="#ef4444" />
              <Text className="font-semibold text-destructive">Sign Out</Text>
            </Button>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

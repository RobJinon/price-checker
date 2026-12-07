import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleIcon } from '@/components/auth/google-icon';
import { ManagedUser } from '@/components/settings/user-management-types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { formatRoleLabel, useAuth } from '@/context/auth-context';
import { supabase } from '@/utils/supabase';

function getInitials(name?: string, email?: string): string {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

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
  const [pendingCount, setPendingCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!canManageUsers) {
        setPendingCount(0);
        return;
      }

      let isMounted = true;
      void (async () => {
        try {
          const { data, error } = await supabase.rpc('admin_list_users');
          if (!isMounted || error) return;
          const count = ((data ?? []) as ManagedUser[]).filter(
            (u) => u.status === 'pending'
          ).length;
          setPendingCount(count);
        } catch {
          // Non-critical badge count lookup
        }
      })();

      return () => {
        isMounted = false;
      };
    }, [canManageUsers])
  );

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    'Google User';
  const avatarUrl =
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined);

  const isAccountBanned = isAuthenticated && isBanned;
  const isPendingApproval = isAuthenticated && !isApproved && !isBanned;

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

  const accessItems = [
    { label: 'Scan barcodes & compare prices', status: 'unlocked' as const },
    { label: 'Use shopping cart & calculate totals', status: 'unlocked' as const },
    { label: 'Browse saved products & stores', status: 'unlocked' as const },
    {
      label: 'Add & edit products, stores, and prices',
      status: canEdit
        ? ('unlocked' as const)
        : isAccountBanned
          ? ('banned' as const)
          : isPendingApproval
            ? ('pending' as const)
            : ('locked' as const),
    },
    ...(canManageUsers
      ? [
          { label: 'Delete products & stores', status: 'unlocked' as const },
          { label: 'Approve users, assign roles & moderate accounts', status: 'unlocked' as const },
        ]
      : []),
  ];

  const badgeLabel = canEdit
    ? formatRoleLabel(role)
    : isAccountBanned
      ? 'Suspended'
      : isPendingApproval
        ? 'Pending Approval'
        : 'Guest Mode';

  const accountDescription = canEdit
    ? `Signed in and approved as ${formatRoleLabel(role)}. All catalog management features are unlocked.`
    : isAccountBanned
      ? 'This account has been suspended from making catalog changes.'
      : isPendingApproval
        ? 'Signed in with Google. Your account is waiting for approval to edit products and stores.'
        : 'Sign in with Google to add, edit, and delete products, stores, and prices.';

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
        contentContainerClassName="gap-4 p-4 pb-8"
        showsVerticalScrollIndicator={false}
      >
        {/* Account Card */}
        <Card className="gap-4 py-5">
          <CardHeader className="px-5">
            <View className="flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Account</CardTitle>
              <Badge
                variant={isAuthenticated ? 'default' : 'secondary'}
                className={
                  canEdit
                    ? 'bg-emerald-500/15'
                    : isAccountBanned
                      ? 'bg-destructive/15'
                      : isPendingApproval
                        ? 'bg-amber-500/15'
                        : undefined
                }
              >
                <Text
                  className={
                    canEdit
                      ? 'text-xs font-semibold text-emerald-500'
                      : isAccountBanned
                        ? 'text-xs font-semibold text-destructive'
                        : isPendingApproval
                          ? 'text-xs font-semibold text-amber-500'
                          : 'text-xs font-medium text-muted-foreground'
                  }
                >
                  {badgeLabel}
                </Text>
              </Badge>
            </View>
            <CardDescription>{accountDescription}</CardDescription>
          </CardHeader>

          <CardContent className="gap-4 px-5">
            {isLoading ? (
              <View className="items-center py-4">
                <ActivityIndicator size="small" color="#10b981" />
              </View>
            ) : isAuthenticated && user ? (
              <>
                <View className="flex-row items-center gap-3">
                  <Avatar
                    alt={displayName}
                    className={`size-12 border ${
                      canEdit
                        ? 'border-emerald-500/40'
                        : isAccountBanned
                          ? 'border-destructive/50'
                          : 'border-amber-500/40'
                    }`}
                  >
                    {avatarUrl ? <AvatarImage source={{ uri: avatarUrl }} /> : null}
                    <AvatarFallback>
                      <Text className="text-sm font-bold text-foreground">
                        {getInitials(displayName, user.email)}
                      </Text>
                    </AvatarFallback>
                  </Avatar>

                  <View className="flex-1">
                    <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                      {displayName}
                    </Text>
                    {Boolean(user.email) && (
                      <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                        {user.email}
                      </Text>
                    )}
                  </View>
                </View>

                {isAccountBanned && (
                  <View className="flex-row items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3">
                    <Ban size={16} color="#ef4444" style={{ marginTop: 2 }} />
                    <View className="flex-1 gap-0.5">
                      <Text className="text-xs font-semibold text-destructive">
                        Account Suspended
                      </Text>
                      <Text className="text-xs leading-4 text-muted-foreground">
                        An administrator has restricted this account. You can still scan barcodes
                        and use the shopping cart.
                      </Text>
                    </View>
                  </View>
                )}

                {isPendingApproval && (
                  <View className="gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <View className="flex-row items-start gap-2.5">
                      <Clock size={16} color="#f59e0b" style={{ marginTop: 2 }} />
                      <View className="flex-1 gap-0.5">
                        <Text className="text-xs font-semibold text-amber-500">
                          Awaiting Admin Approval
                        </Text>
                        <Text className="text-xs leading-4 text-muted-foreground">
                          Catalog edits are restricted to approved accounts. Once your email is
                          approved, tap Refresh Status below.
                        </Text>
                      </View>
                    </View>

                    <Button
                      size="sm"
                      variant="outline"
                      onPress={handleRefreshApproval}
                      disabled={isCheckingApproval}
                      className="w-full flex-row items-center justify-center gap-2"
                    >
                      {isCheckingApproval ? (
                        <ActivityIndicator size="small" color="#f59e0b" />
                      ) : (
                        <RefreshCw size={14} color="#f59e0b" />
                      )}
                      <Text className="text-xs font-semibold">
                        {isCheckingApproval ? 'Checking Status...' : 'Refresh Status'}
                      </Text>
                    </Button>
                  </View>
                )}

                <Separator />

                {/* Feature Access */}
                <View className="gap-2">
                  <View className="flex-row items-center gap-1.5">
                    <ShieldCheck size={14} color="#10b981" />
                    <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Feature Access
                    </Text>
                  </View>
                  <View className="gap-2">
                    {accessItems.map((item) => (
                      <View key={item.label} className="flex-row items-center gap-2.5">
                        {item.status === 'unlocked' ? (
                          <CheckCircle2 size={15} color="#10b981" />
                        ) : item.status === 'banned' ? (
                          <Ban size={14} color="#ef4444" />
                        ) : item.status === 'pending' ? (
                          <Clock size={14} color="#f59e0b" />
                        ) : (
                          <Lock size={14} color="#71717a" />
                        )}
                        <Text
                          className={
                            item.status === 'unlocked'
                              ? 'flex-1 text-xs text-foreground'
                              : 'flex-1 text-xs text-muted-foreground'
                          }
                        >
                          {item.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>

                <Separator />

                <View className="flex-row gap-2.5">
                  <Button
                    variant="outline"
                    disabled={isSigningIn}
                    onPress={signInWithGoogle}
                    className="flex-1 flex-row items-center justify-center gap-2"
                  >
                    {isSigningIn ? (
                      <ActivityIndicator size="small" color="#10b981" />
                    ) : (
                      <ArrowLeftRight size={15} color="#a1a1aa" />
                    )}
                    <Text className="font-semibold">
                      {isSigningIn ? 'Switching...' : 'Switch User'}
                    </Text>
                  </Button>

                  <Button
                    variant="outline"
                    disabled={isSigningIn}
                    onPress={handleSignOut}
                    className="flex-1 flex-row items-center justify-center gap-2"
                  >
                    <LogOut size={15} color="#ef4444" />
                    <Text className="font-semibold text-destructive">Sign Out</Text>
                  </Button>
                </View>
              </>
            ) : (
              <>
                <View className="flex-row items-center gap-3 rounded-xl border border-border bg-secondary/40 p-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-secondary">
                    <User size={18} color="#71717a" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-foreground">
                      Browsing as Guest
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      Scanner, cart, and read-only catalog access
                    </Text>
                  </View>
                </View>

                <Separator />

                {/* Feature Access */}
                <View className="gap-2">
                  <View className="flex-row items-center gap-1.5">
                    <ShieldCheck size={14} color="#10b981" />
                    <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Feature Access
                    </Text>
                  </View>
                  <View className="gap-2">
                    {accessItems.map((item) => (
                      <View key={item.label} className="flex-row items-center gap-2.5">
                        {item.status === 'unlocked' ? (
                          <CheckCircle2 size={15} color="#10b981" />
                        ) : item.status === 'banned' ? (
                          <Ban size={14} color="#ef4444" />
                        ) : item.status === 'pending' ? (
                          <Clock size={14} color="#f59e0b" />
                        ) : (
                          <Lock size={14} color="#71717a" />
                        )}
                        <Text
                          className={
                            item.status === 'unlocked'
                              ? 'flex-1 text-xs text-foreground'
                              : 'flex-1 text-xs text-muted-foreground'
                          }
                        >
                          {item.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>

                <Separator />

                <Button
                  onPress={signInWithGoogle}
                  disabled={isSigningIn}
                  className="w-full flex-row items-center justify-center gap-2.5"
                >
                  {isSigningIn ? (
                    <ActivityIndicator size="small" color="#10b981" />
                  ) : (
                    <GoogleIcon size={18} />
                  )}
                  <Text className="font-semibold">
                    {isSigningIn ? 'Signing in...' : 'Continue with Google'}
                  </Text>
                </Button>
              </>
            )}
          </CardContent>
        </Card>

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
              <View className="h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15">
                <Users size={18} color="#10b981" />
              </View>

              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-semibold text-card-foreground">
                  User Management
                </Text>
                <Text className="text-xs text-muted-foreground">
                  Approve users, assign roles, ban or delete accounts
                </Text>
              </View>

              {pendingCount > 0 && (
                <Badge className="bg-amber-500/15">
                  <Text className="text-xs font-bold text-amber-500">
                    {pendingCount} pending
                  </Text>
                </Badge>
              )}

              <ChevronRight size={18} color="#71717a" />
            </Pressable>
          </View>
        )}

        {/* Upcoming Preferences */}
        <Card className="gap-2 py-5">
          <CardContent className="flex-row items-center gap-3 px-5">
            <View className="h-10 w-10 items-center justify-center rounded-full bg-secondary">
              <Settings size={18} color="#71717a" />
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
      </ScrollView>
    </SafeAreaView>
  );
}

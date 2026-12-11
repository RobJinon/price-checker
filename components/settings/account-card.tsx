import { User as SupabaseUser } from '@supabase/supabase-js';
import * as Haptics from 'expo-haptics';
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { GoogleIcon } from '@/components/auth/google-icon';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { formatRoleLabel, UserRole } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import { getUserInitials } from '@/lib/user-helpers';

export type AccountCardProps = {
  user: SupabaseUser | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isApproved: boolean;
  isBanned: boolean;
  canEdit: boolean;
  canManageUsers: boolean;
  isLoading: boolean;
  isCheckingApproval: boolean;
  isSigningIn: boolean;
  onSignInOrSwitch: () => void;
  onRefreshApproval: () => void;
};

export function AccountCard({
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
  onSignInOrSwitch,
  onRefreshApproval,
}: AccountCardProps) {
  const { colors } = useAppTheme();
  const [isAccountExpanded, setIsAccountExpanded] = useState(false);

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    'Google User';
  const avatarUrl =
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined);

  const isAccountBanned = isAuthenticated && isBanned;
  const isPendingApproval = isAuthenticated && !isApproved && !isBanned;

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
    ? `Signed in as ${formatRoleLabel(role)}. All catalog management features are unlocked.`
    : isAccountBanned
      ? 'This account has been suspended from making catalog changes.'
      : isPendingApproval
        ? 'Signed in with Google. Your account is waiting for approval to edit products and stores.'
        : 'Sign in with Google to add, edit, and delete products, stores, and prices.';

  return (
    <Animated.View layout={LinearTransition.duration(200)}>
      <Card className="py-5">
        <CardContent className="gap-3.5 px-5">
          {isLoading ? (
            <View className="items-center py-4">
              <ActivityIndicator size="small" color={colors.brandText} />
            </View>
          ) : (
            <Collapsible open={isAccountExpanded} onOpenChange={setIsAccountExpanded}>
              <View className="gap-3.5">
                {/* Pressable Profile Row: Tap to Switch User (or Sign in as Guest) */}
                <Pressable
                  onPress={onSignInOrSwitch}
                  disabled={isSigningIn}
                  accessibilityLabel={
                    isAuthenticated ? 'Switch Google account' : 'Sign in with Google'
                  }
                  className="flex-row items-center gap-3 rounded-xl p-1 active:bg-secondary/60"
                >
                  {isAuthenticated && user ? (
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
                          {getUserInitials(displayName, user.email)}
                        </Text>
                      </AvatarFallback>
                    </Avatar>
                  ) : (
                    <View className="h-12 w-12 items-center justify-center rounded-full bg-secondary">
                      <User size={20} color="#71717a" />
                    </View>
                  )}

                  <View className="flex-1 gap-0.5">
                    <Text
                      className="text-base font-semibold text-foreground"
                      numberOfLines={1}
                    >
                      {isAuthenticated && user ? displayName : 'Guest'}
                    </Text>
                    {isAuthenticated && Boolean(user?.email) ? (
                      <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                        {isSigningIn ? 'Switching account...' : user?.email}
                      </Text>
                    ) : (
                      <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                        {isSigningIn ? 'Signing in...' : 'Not signed in'}
                      </Text>
                    )}
                    {isAuthenticated && (
                      <View className="mt-0.5 flex-row items-center gap-1">
                        <ArrowLeftRight size={11} color={colors.brandText} />
                        <Text className="text-[11px] font-medium text-brand-text">
                          {isSigningIn ? 'Switching user...' : 'Tap to switch user'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View className="shrink-0 flex-row items-center gap-1.5">
                    {isSigningIn && <ActivityIndicator size="small" color={colors.brandText} />}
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
                </Pressable>

                {/* Compact Centered Expand / Collapse Trigger */}
                <CollapsibleTrigger asChild>
                  <Pressable
                    onPress={() => Haptics.selectionAsync()}
                    className="flex-row items-center gap-1 self-center rounded-full bg-secondary/60 px-3 py-1 active:opacity-75"
                  >
                    <Text className="text-xs font-medium text-muted-foreground">
                      {isAccountExpanded ? 'See less' : 'See more'}
                    </Text>
                    {isAccountExpanded ? (
                      <ChevronUp size={14} color="#71717a" />
                    ) : (
                      <ChevronDown size={14} color="#71717a" />
                    )}
                  </Pressable>
                </CollapsibleTrigger>

                {/* Collapsible Details: Description, Notices, Feature Access */}
                <CollapsibleContent>
                  <Animated.View entering={FadeIn.duration(180)} className="gap-3.5 pt-1">
                    <Text className="text-xs leading-5 text-muted-foreground">
                      {accountDescription}
                    </Text>

                    {isAccountBanned && (
                      <View className="flex-row items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3">
                        <Ban size={16} color="#ef4444" style={{ marginTop: 2 }} />
                        <View className="flex-1 gap-0.5">
                          <Text className="text-xs font-semibold text-destructive">
                            Account Suspended
                          </Text>
                          <Text className="text-xs leading-4 text-muted-foreground">
                            An administrator has restricted this account. You can still scan
                            barcodes and use the shopping cart.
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
                              Catalog edits are restricted to approved accounts. Once your
                              email is approved, tap Refresh Status below.
                            </Text>
                          </View>
                        </View>

                        <Button
                          size="sm"
                          variant="outline"
                          onPress={onRefreshApproval}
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
                        <ShieldCheck size={14} color={colors.brandText} />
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
                  </Animated.View>
                </CollapsibleContent>

                {!isAuthenticated && (
                  <>
                    <Separator />
                    <Button
                      onPress={onSignInOrSwitch}
                      disabled={isSigningIn}
                      className="w-full flex-row items-center justify-center gap-2.5"
                    >
                      {isSigningIn ? (
                        <ActivityIndicator size="small" color={colors.primaryForeground} />
                      ) : (
                        <View className="h-6 w-6 items-center justify-center rounded-full bg-white">
                          <GoogleIcon size={15} />
                        </View>
                      )}
                      <Text className="font-semibold">
                        {isSigningIn ? 'Signing in...' : 'Continue with Google'}
                      </Text>
                    </Button>
                  </>
                )}
              </View>
            </Collapsible>
          )}
        </CardContent>
      </Card>
    </Animated.View>
  );
}

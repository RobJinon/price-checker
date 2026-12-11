import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Lock, UserPlus, Users } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddApprovedEmailDialog } from '@/components/settings/add-approved-email-dialog';
import { ManageUserDialog } from '@/components/settings/manage-user-dialog';
import { ManagedUserCard } from '@/components/settings/managed-user-card';
import { ManagedUser } from '@/components/settings/user-management-types';
import { UsersFilterBar } from '@/components/settings/users-filter-bar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useAuth } from '@/context/auth-context';
import { useNotifications } from '@/context/notifications-context';
import { useAppTheme } from '@/context/theme-context';
import {
  countUsersByStatus,
  filterManagedUsers,
  UserStatusFilter,
} from '@/lib/user-helpers';
import { supabase } from '@/utils/supabase';

const VALID_FILTERS: UserStatusFilter[] = ['all', 'pending', 'approved', 'banned'];

function resolveInitialFilter(raw?: string | string[]): UserStatusFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && VALID_FILTERS.includes(value as UserStatusFilter)
    ? (value as UserStatusFilter)
    : 'all';
}

export default function UserManagementScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { filter: routeFilter } = useLocalSearchParams<{ filter?: string | string[] }>();
  const { showAlert } = useAlertDialog();
  const { user: currentUser, canManageUsers } = useAuth();
  const { lastSignupEventAt, refreshPendingCount } = useNotifications();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<UserStatusFilter>(() =>
    resolveInitialFilter(routeFilter)
  );
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [isAddEmailOpen, setIsAddEmailOpen] = useState(false);
  const [quickApprovingEmail, setQuickApprovingEmail] = useState<string | null>(null);
  const lastSeenEventRef = useRef<string | null>(lastSignupEventAt);

  const loadUsers = useCallback(
    async (silent = false) => {
      if (!canManageUsers) return;
      if (!silent) setIsLoading(true);
      setLoadError(null);
      try {
        const { data, error } = await supabase.rpc('admin_list_users');
        if (error) throw error;
        setUsers((data ?? []) as ManagedUser[]);
      } catch (error) {
        console.error('Failed to load users:', error);
        setLoadError(
          error instanceof Error ? error.message : 'Could not load users from Supabase.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canManageUsers]
  );

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  // Apply filter param when opened from a push notification tap (e.g. ?filter=pending)
  useEffect(() => {
    if (!routeFilter) return;
    setStatusFilter(resolveInitialFilter(routeFilter));
  }, [routeFilter]);

  // Live-refresh when a new user signs up or another admin updates access
  useEffect(() => {
    if (!canManageUsers || !lastSignupEventAt) return;
    if (lastSeenEventRef.current === lastSignupEventAt) return;
    lastSeenEventRef.current = lastSignupEventAt;
    void loadUsers(true);
  }, [canManageUsers, lastSignupEventAt, loadUsers]);

  const handleUsersUpdated = useCallback(async () => {
    await Promise.all([loadUsers(true), refreshPendingCount()]);
  }, [loadUsers, refreshPendingCount]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await handleUsersUpdated();
  }, [handleUsersUpdated]);

  const counts = useMemo(() => countUsersByStatus(users), [users]);

  const filteredUsers = useMemo(
    () => filterManagedUsers(users, searchQuery, statusFilter),
    [users, searchQuery, statusFilter]
  );

  const handleQuickApprove = async (target: ManagedUser) => {
    setQuickApprovingEmail(target.email);
    try {
      const { error } = await supabase.rpc('admin_upsert_user_access', {
        target_email: target.email,
        target_role: target.role || 'editor',
        target_status: 'approved',
        target_note: target.note,
      });
      if (error) throw error;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await handleUsersUpdated();
    } catch (error) {
      console.warn('Quick approve failed:', error);
      showAlert({
        title: 'Approval Failed',
        description: error instanceof Error ? error.message : 'Could not approve user.',
        destructive: true,
      });
    } finally {
      setQuickApprovingEmail(null);
    }
  };

  if (!canManageUsers) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            className="h-9 w-9 items-center justify-center rounded-full bg-secondary active:opacity-75"
          >
            <ArrowLeft size={18} color="#a1a1aa" />
          </Pressable>
          <Text className="text-xl font-bold text-foreground">User Management</Text>
        </View>

        <View className="flex-1 items-center justify-center gap-3 px-8">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-secondary">
            <Lock size={24} color="#71717a" />
          </View>
          <Text className="text-center text-base font-semibold text-foreground">
            Restricted Access
          </Text>
          <Text className="text-center text-xs leading-5 text-muted-foreground">
            Only approved Owner, Developer, or Admin accounts can manage users.
          </Text>
          <Button variant="outline" onPress={() => router.back()} className="mt-1">
            <Text>Back to Settings</Text>
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {/* Header */}
      <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
        <View className="flex-1 flex-row items-center gap-3 pr-2">
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityLabel="Back to Settings"
            className="h-9 w-9 items-center justify-center rounded-full bg-secondary active:opacity-75"
          >
            <ArrowLeft size={18} color="#a1a1aa" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-xl font-bold text-foreground" numberOfLines={1}>
              User Management
            </Text>
            <Text className="text-xs text-muted-foreground">
              {counts.all} {counts.all === 1 ? 'account' : 'accounts'}
              {counts.pending > 0 ? ` • ${counts.pending} pending` : ''}
            </Text>
          </View>
        </View>

        <Button size="sm" onPress={() => setIsAddEmailOpen(true)}>
          <Icon as={UserPlus} size={15} />
          <Text>Pre-Approve</Text>
        </Button>
      </View>

      <UsersFilterBar
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        statusFilter={statusFilter}
        onSelectStatusFilter={setStatusFilter}
        counts={counts}
      />

      {/* Users List */}
      {isLoading ? (
        <View className="flex-1 items-center justify-center gap-2">
          <ActivityIndicator size="large" color={colors.brandText} />
          <Text className="text-xs text-muted-foreground">Loading users...</Text>
        </View>
      ) : loadError ? (
        <View className="flex-1 items-center justify-center gap-3 px-6">
          <Text className="text-center text-sm font-semibold text-destructive">
            Could not load users
          </Text>
          <Text className="text-center text-xs text-muted-foreground">{loadError}</Text>
          <Button variant="outline" size="sm" onPress={() => void loadUsers()}>
            <Text>Try Again</Text>
          </Button>
        </View>
      ) : (
        <FlatList
          data={filteredUsers}
          keyExtractor={(item) => item.email}
          contentContainerClassName="gap-3 p-4 pb-8"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
          }
          renderItem={({ item }) => (
            <ManagedUserCard
              item={item}
              isSelf={
                Boolean(currentUser?.email) &&
                currentUser!.email!.toLowerCase() === item.email.toLowerCase()
              }
              isApproving={quickApprovingEmail === item.email}
              onPress={setSelectedUser}
              onQuickApprove={(target) => void handleQuickApprove(target)}
            />
          )}
          ListEmptyComponent={
            <View className="items-center justify-center gap-2 py-16">
              <Users size={36} color="#71717a" />
              <Text className="text-base font-semibold text-foreground">No users found</Text>
              <Text className="text-center text-xs text-muted-foreground">
                Try clearing your search filter or tap "Pre-Approve" to add an email.
              </Text>
            </View>
          }
        />
      )}

      <ManageUserDialog
        targetUser={selectedUser}
        onClose={() => setSelectedUser(null)}
        onUpdated={handleUsersUpdated}
      />

      <AddApprovedEmailDialog
        open={isAddEmailOpen}
        onClose={() => setIsAddEmailOpen(false)}
        onAdded={handleUsersUpdated}
      />
    </SafeAreaView>
  );
}

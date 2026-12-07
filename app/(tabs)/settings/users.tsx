import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ChevronRight,
  Lock,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddApprovedEmailDialog } from '@/components/settings/add-approved-email-dialog';
import { ManageUserDialog } from '@/components/settings/manage-user-dialog';
import { ManagedUser } from '@/components/settings/user-management-types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { formatRoleLabel, useAuth, UserAccessStatus, UserRole } from '@/context/auth-context';
import { supabase } from '@/utils/supabase';

type StatusFilter = 'all' | UserAccessStatus;

function getInitials(name?: string | null, email?: string): string {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getRoleBadgeStyle(role: UserRole): { bg: string; text: string } {
  switch (role) {
    case 'owner':
      return { bg: 'bg-purple-500/15', text: 'text-purple-500' };
    case 'developer':
      return { bg: 'bg-sky-500/15', text: 'text-sky-500' };
    case 'admin':
      return { bg: 'bg-emerald-500/15', text: 'text-emerald-500' };
    default:
      return { bg: 'bg-secondary', text: 'text-secondary-foreground' };
  }
}

export default function UserManagementScreen() {
  const router = useRouter();
  const { showAlert } = useAlertDialog();
  const { user: currentUser, canManageUsers } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [isAddEmailOpen, setIsAddEmailOpen] = useState(false);
  const [quickApprovingEmail, setQuickApprovingEmail] = useState<string | null>(null);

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

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadUsers(true);
  }, [loadUsers]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let banned = 0;
    for (const u of users) {
      if (u.status === 'pending') pending += 1;
      else if (u.status === 'approved') approved += 1;
      else if (u.status === 'banned') banned += 1;
    }
    return { all: users.length, pending, approved, banned };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name?.toLowerCase().includes(q) ?? false) ||
        u.role.toLowerCase().includes(q) ||
        (u.note?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [users, searchQuery, statusFilter]);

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
      await loadUsers(true);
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

  const filters: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'approved', label: 'Approved', count: counts.approved },
    { key: 'banned', label: 'Banned', count: counts.banned },
  ];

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
          <UserPlus size={15} />
          <Text>Pre-Approve</Text>
        </Button>
      </View>

      {/* Search & Status Filters */}
      <View className="gap-2.5 border-b border-border px-4 py-3">
        <View className="relative justify-center">
          <View className="absolute left-3 z-10">
            <Search size={16} color="#71717a" />
          </View>
          <Input
            className="pl-9 pr-9"
            placeholder="Search name, email, role, or note..."
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <Pressable
              onPress={() => setSearchQuery('')}
              className="absolute right-3 z-10 p-1"
            >
              <X size={16} color="#71717a" />
            </Pressable>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-1.5">
            {filters.map((f) => {
              const active = statusFilter === f.key;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => setStatusFilter(f.key)}
                  className={`rounded-full border px-3 py-1 ${
                    active
                      ? 'border-primary bg-primary'
                      : 'border-border bg-secondary'
                  }`}
                >
                  <Text
                    className={`text-xs ${
                      active
                        ? 'font-semibold text-primary-foreground'
                        : 'text-secondary-foreground'
                    }`}
                  >
                    {f.label} ({f.count})
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Users List */}
      {isLoading ? (
        <View className="flex-1 items-center justify-center gap-2">
          <ActivityIndicator size="large" color="#10b981" />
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
          renderItem={({ item }) => {
            const isSelf =
              Boolean(currentUser?.email) &&
              currentUser!.email!.toLowerCase() === item.email.toLowerCase();
            const roleBadge = getRoleBadgeStyle(item.role);
            const statusBadge =
              item.status === 'approved'
                ? { label: 'Approved', bg: 'bg-emerald-500/15', text: 'text-emerald-500' }
                : item.status === 'banned'
                  ? { label: 'Banned', bg: 'bg-destructive/15', text: 'text-destructive' }
                  : { label: 'Pending', bg: 'bg-amber-500/15', text: 'text-amber-500' };
            const isApprovingThis = quickApprovingEmail === item.email;

            return (
              <Pressable
                onPress={() => setSelectedUser(item)}
                className="flex-row items-center gap-3 rounded-xl border border-border bg-card p-4 active:opacity-85"
              >
                <Avatar
                  alt={item.full_name || item.email}
                  className="size-11 border border-border"
                >
                  {item.avatar_url ? (
                    <AvatarImage source={{ uri: item.avatar_url }} />
                  ) : null}
                  <AvatarFallback>
                    <Text className="text-xs font-bold text-foreground">
                      {getInitials(item.full_name, item.email)}
                    </Text>
                  </AvatarFallback>
                </Avatar>

                <View className="flex-1 gap-0.5">
                  <View className="flex-row items-center gap-1.5">
                    <Text
                      className="shrink text-base font-semibold text-card-foreground"
                      numberOfLines={1}
                    >
                      {item.full_name || item.email}
                    </Text>
                    {isSelf && (
                      <Badge variant="outline" className="px-1.5 py-0">
                        <Text className="text-[10px] text-muted-foreground">You</Text>
                      </Badge>
                    )}
                  </View>

                  {Boolean(item.full_name) && (
                    <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                      {item.email}
                    </Text>
                  )}

                  <View className="mt-1.5 flex-row flex-wrap items-center gap-1.5">
                    <Badge className={`px-2 py-0.5 ${statusBadge.bg}`}>
                      <Text className={`text-[11px] font-semibold ${statusBadge.text}`}>
                        {statusBadge.label}
                      </Text>
                    </Badge>

                    {item.status !== 'pending' && (
                      <Badge className={`px-2 py-0.5 ${roleBadge.bg}`}>
                        <Text className={`text-[11px] font-semibold ${roleBadge.text}`}>
                          {formatRoleLabel(item.role)}
                        </Text>
                      </Badge>
                    )}

                    {Boolean(item.note) && (
                      <Text
                        className="text-xs text-muted-foreground"
                        numberOfLines={1}
                      >
                        • {item.note}
                      </Text>
                    )}
                  </View>
                </View>

                {item.status === 'pending' && !isSelf ? (
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void handleQuickApprove(item);
                    }}
                    disabled={isApprovingThis}
                    className="flex-row items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 active:bg-emerald-600"
                  >
                    {isApprovingThis ? (
                      <ActivityIndicator size="small" color="#000000" />
                    ) : (
                      <UserCheck size={14} color="#000000" />
                    )}
                    <Text className="text-xs font-bold text-black">Approve</Text>
                  </Pressable>
                ) : (
                  <ChevronRight size={18} color="#71717a" />
                )}
              </Pressable>
            );
          }}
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
        onUpdated={() => loadUsers(true)}
      />

      <AddApprovedEmailDialog
        open={isAddEmailOpen}
        onClose={() => setIsAddEmailOpen(false)}
        onAdded={() => loadUsers(true)}
      />
    </SafeAreaView>
  );
}

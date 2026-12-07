import * as Haptics from 'expo-haptics';
import {
  Ban,
  CheckCircle2,
  Clock,
  Shield,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ManagedUser } from '@/components/settings/user-management-types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import {
  formatRoleLabel,
  ROLE_OPTIONS,
  ROLE_RANK,
  useAuth,
  UserAccessStatus,
  UserRole,
} from '@/context/auth-context';
import { supabase } from '@/utils/supabase';

type ManageUserDialogProps = {
  targetUser: ManagedUser | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
};

function getInitials(name?: string | null, email?: string): string {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function ManageUserDialog({
  targetUser,
  onClose,
  onUpdated,
}: ManageUserDialogProps) {
  const { showAlert, showConfirm } = useAlertDialog();
  const { user: currentUser, role: callerRole } = useAuth();
  const [selectedRole, setSelectedRole] = useState<UserRole>('editor');
  const [noteDraft, setNoteDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const keyboardOffset = useSharedValue(0);
  const animatedDialogStyle = useAnimatedStyle(() => ({
    marginBottom: keyboardOffset.value,
  }));

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      keyboardOffset.value = withTiming(e.endCoordinates.height, { duration: 250 });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardOffset.value = withTiming(0, { duration: 200 });
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [keyboardOffset]);

  useEffect(() => {
    if (targetUser) {
      setSelectedRole(targetUser.role ?? 'editor');
      setNoteDraft(targetUser.note ?? '');
      keyboardOffset.value = 0;
    }
  }, [targetUser, keyboardOffset]);

  if (!targetUser) return null;

  const isSelf =
    Boolean(currentUser?.email) &&
    currentUser!.email!.toLowerCase() === targetUser.email.toLowerCase();

  const callerRank = callerRole ? ROLE_RANK[callerRole] : 0;
  const targetRank = targetUser.role ? ROLE_RANK[targetUser.role] : 0;
  const canModifyTarget =
    !isSelf &&
    (callerRole === 'owner' ||
      (targetUser.status === 'pending' && callerRank >= 2) ||
      callerRank > targetRank);

  const canAssignRole = (candidateRole: UserRole) => {
    if (!canModifyTarget) return false;
    if (candidateRole === 'owner') return callerRole === 'owner';
    if (callerRole === 'owner') return true;
    return ROLE_RANK[candidateRole] <= callerRank;
  };

  const runAccessUpdate = async (
    nextStatus: UserAccessStatus,
    nextRole: UserRole = selectedRole
  ) => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase.rpc('admin_upsert_user_access', {
        target_email: targetUser.email,
        target_role: nextRole,
        target_status: nextStatus,
        target_note: noteDraft.trim(),
      });

      if (error) throw error;

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await onUpdated();
      onClose();
    } catch (error) {
      console.warn('Failed to update user access:', error);
      const message =
        error instanceof Error ? error.message : 'Could not update user access.';
      showAlert({
        title: 'Update Failed',
        description: message,
        destructive: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmBan = () => {
    showConfirm({
      title: 'Ban User',
      description: (
        <>
          Ban{' '}
          <Text className="font-semibold text-foreground">
            {targetUser.full_name || targetUser.email}
          </Text>
          ? Their active sessions will be revoked and they will be blocked from signing in or
          making changes.
        </>
      ),
      confirmLabel: 'Ban User',
      destructive: true,
      onConfirm: () => runAccessUpdate('banned'),
    });
  };

  const handleConfirmDelete = () => {
    showConfirm({
      title: 'Delete User Permanently',
      description: (
        <>
          Permanently remove{' '}
          <Text className="font-bold text-foreground">
            {targetUser.full_name || targetUser.email}
          </Text>{' '}
          from approved users and Supabase Auth? This cannot be undone.
        </>
      ),
      confirmLabel: 'Delete User',
      destructive: true,
      onConfirm: async () => {
        setIsSubmitting(true);
        try {
          const { error } = await supabase.rpc('admin_delete_user', {
            target_email: targetUser.email,
          });
          if (error) throw error;

          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          await onUpdated();
          onClose();
        } catch (error) {
          console.warn('Failed to delete user:', error);
          const message =
            error instanceof Error ? error.message : 'Could not delete user.';
          showAlert({
            title: 'Delete Failed',
            description: message,
            destructive: true,
          });
        } finally {
          setIsSubmitting(false);
        }
      },
    });
  };

  const statusBadge =
    targetUser.status === 'approved'
      ? { label: 'Approved', bg: 'bg-emerald-500/15', text: 'text-emerald-500' }
      : targetUser.status === 'banned'
        ? { label: 'Banned', bg: 'bg-destructive/15', text: 'text-destructive' }
        : { label: 'Pending', bg: 'bg-amber-500/15', text: 'text-amber-500' };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <DialogContent className="max-h-full w-[92vw] max-w-md border-0 bg-transparent p-0 shadow-none">
        <Animated.View
          style={animatedDialogStyle}
          className="max-h-[85vh] gap-4 rounded-lg border border-border bg-background p-6 shadow-lg"
        >
          <DialogHeader>
            <View className="flex-row items-center gap-3 pr-6">
              <Avatar
                alt={targetUser.full_name || targetUser.email}
                className="size-11 border border-border"
              >
                {targetUser.avatar_url ? (
                  <AvatarImage source={{ uri: targetUser.avatar_url }} />
                ) : null}
                <AvatarFallback>
                  <Text className="text-xs font-bold text-foreground">
                    {getInitials(targetUser.full_name, targetUser.email)}
                  </Text>
                </AvatarFallback>
              </Avatar>

              <View className="flex-1 gap-0.5">
                <DialogTitle numberOfLines={1}>
                  {targetUser.full_name || targetUser.email}
                </DialogTitle>
                <DialogDescription numberOfLines={1}>{targetUser.email}</DialogDescription>
                <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                  <Badge className={statusBadge.bg}>
                    <Text className={`text-[10px] font-semibold ${statusBadge.text}`}>
                      {statusBadge.label}
                    </Text>
                  </Badge>
                  {targetUser.status !== 'pending' && (
                    <Badge variant="secondary">
                      <Text className="text-[10px] font-semibold">
                        {formatRoleLabel(targetUser.role)}
                      </Text>
                    </Badge>
                  )}
                  {!targetUser.user_id && (
                    <Badge variant="outline">
                      <Text className="text-[10px] text-muted-foreground">Not signed in yet</Text>
                    </Badge>
                  )}
                </View>
              </View>
            </View>
          </DialogHeader>

          <ScrollView
            className="max-h-full flex-shrink"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            <View className="gap-4 pr-0.5">
              {!canModifyTarget ? (
                <View className="rounded-xl border border-border bg-secondary/40 p-3.5">
                  <Text className="text-xs leading-5 text-muted-foreground">
                    {isSelf
                      ? 'You cannot change your own role, ban, or delete your own account.'
                      : `Your role (${formatRoleLabel(callerRole)}) cannot modify a ${formatRoleLabel(
                          targetUser.role
                        )} account.`}
                  </Text>
                </View>
              ) : (
                <>
                  {/* Role Selector */}
                  <View className="gap-2">
                    <View className="flex-row items-center gap-1.5">
                      <Shield size={14} color="#10b981" />
                      <Label>Assign Role</Label>
                    </View>

                    <View className="gap-2">
                      {ROLE_OPTIONS.map((option) => {
                        const allowed = canAssignRole(option.value);
                        const selected = selectedRole === option.value;
                        return (
                          <Pressable
                            key={option.value}
                            disabled={!allowed || isSubmitting}
                            onPress={() => {
                              Haptics.selectionAsync();
                              setSelectedRole(option.value);
                            }}
                            className={`rounded-xl border px-3.5 py-2.5 ${
                              selected
                                ? 'border-emerald-500 bg-emerald-500/10'
                                : 'border-border bg-card'
                            } ${!allowed ? 'opacity-40' : 'active:opacity-80'}`}
                          >
                            <View className="flex-row items-center justify-between">
                              <Text
                                className={`text-sm font-semibold ${
                                  selected ? 'text-emerald-500' : 'text-foreground'
                                }`}
                              >
                                {option.label}
                              </Text>
                              {selected && <CheckCircle2 size={16} color="#10b981" />}
                            </View>
                            <Text className="mt-0.5 text-xs text-muted-foreground">
                              {option.description}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {/* Optional Note */}
                  <View className="gap-1.5">
                    <Label nativeID="user-note-label">Note (Optional)</Label>
                    <Input
                      aria-labelledby="user-note-label"
                      placeholder="e.g., Store manager, Co-owner..."
                      value={noteDraft}
                      onChangeText={setNoteDraft}
                      editable={!isSubmitting}
                    />
                  </View>

                  <Separator />

                  {/* Moderation Actions */}
                  <View className="gap-2">
                    <Text className="text-xs font-semibold uppercase text-muted-foreground">
                      Account Actions
                    </Text>

                    <View className="flex-row flex-wrap gap-2">
                      {targetUser.status === 'approved' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isSubmitting}
                          onPress={() => void runAccessUpdate('pending')}
                          className="flex-1 flex-row items-center justify-center gap-1.5"
                        >
                          <UserX size={14} color="#f59e0b" />
                          <Text className="text-xs font-semibold text-amber-500">Unapprove</Text>
                        </Button>
                      )}

                      {targetUser.status === 'banned' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isSubmitting}
                          onPress={() => void runAccessUpdate('pending')}
                          className="flex-1 flex-row items-center justify-center gap-1.5"
                        >
                          <Clock size={14} color="#f59e0b" />
                          <Text className="text-xs font-semibold text-amber-500">
                            Unban (Pending)
                          </Text>
                        </Button>
                      )}

                      {targetUser.status !== 'banned' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isSubmitting}
                          onPress={handleConfirmBan}
                          className="flex-1 flex-row items-center justify-center gap-1.5 border-destructive/40"
                        >
                          <Ban size={14} color="#ef4444" />
                          <Text className="text-xs font-semibold text-destructive">Ban</Text>
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={isSubmitting}
                        onPress={handleConfirmDelete}
                        className="flex-1 flex-row items-center justify-center gap-1.5"
                      >
                        <Trash2 size={14} color="#ffffff" />
                        <Text className="text-xs font-semibold text-white">Delete</Text>
                      </Button>
                    </View>
                  </View>
                </>
              )}
            </View>
          </ScrollView>

          <DialogFooter className="flex-row gap-2.5 pt-1">
            <Button
              variant="outline"
              disabled={isSubmitting}
              onPress={onClose}
              className="flex-1"
            >
              <Text>Close</Text>
            </Button>

            {canModifyTarget && (
              <Button
                disabled={isSubmitting}
                onPress={() => void runAccessUpdate('approved', selectedRole)}
                className="flex-1 flex-row items-center justify-center gap-1.5 bg-emerald-500 active:bg-emerald-600"
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <UserCheck size={15} color="#000000" />
                )}
                <Text className="font-bold text-black">
                  {targetUser.status === 'approved'
                    ? 'Save Role'
                    : targetUser.status === 'banned'
                      ? 'Unban & Approve'
                      : 'Approve User'}
                </Text>
              </Button>
            )}
          </DialogFooter>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

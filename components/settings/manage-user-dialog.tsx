import * as Haptics from 'expo-haptics';
import { Shield, UserCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { RoleSelector } from '@/components/settings/role-selector';
import { ManagedUser } from '@/components/settings/user-management-types';
import { UserModerationActions } from '@/components/settings/user-moderation-actions';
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
  useAuth,
  UserAccessStatus,
  UserRole,
} from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';
import {
  canAssignRole,
  canModifyTargetUser,
  getUserInitials,
  getUserStatusBadgeStyle,
} from '@/lib/user-helpers';
import { supabase } from '@/utils/supabase';

type ManageUserDialogProps = {
  targetUser: ManagedUser | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
};

export function ManageUserDialog({
  targetUser,
  onClose,
  onUpdated,
}: ManageUserDialogProps) {
  const { colors } = useAppTheme();
  const { showAlert, showConfirm } = useAlertDialog();
  const { user: currentUser, role: callerRole } = useAuth();
  const [selectedRole, setSelectedRole] = useState<UserRole>('editor');
  const [noteDraft, setNoteDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();

  useEffect(() => {
    if (targetUser) {
      setSelectedRole(targetUser.role ?? 'editor');
      setNoteDraft(targetUser.note ?? '');
      resetKeyboardOffset();
    }
  }, [targetUser, resetKeyboardOffset]);

  if (!targetUser) return null;

  const isSelf =
    Boolean(currentUser?.email) &&
    currentUser!.email!.toLowerCase() === targetUser.email.toLowerCase();

  const canModifyTarget = canModifyTargetUser(callerRole, targetUser, isSelf);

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

  const statusBadge = getUserStatusBadgeStyle(targetUser.status);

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
                    {getUserInitials(targetUser.full_name, targetUser.email)}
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
                      <Shield size={14} color={colors.brandText} />
                      <Label>Assign Role</Label>
                    </View>

                    <RoleSelector
                      selectedRole={selectedRole}
                      onSelectRole={setSelectedRole}
                      isRoleAllowed={(candidate) => canAssignRole(callerRole, candidate)}
                      disabled={isSubmitting}
                    />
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

                  <UserModerationActions
                    status={targetUser.status}
                    isSubmitting={isSubmitting}
                    onUnapprove={() => void runAccessUpdate('pending')}
                    onUnbanToPending={() => void runAccessUpdate('pending')}
                    onBan={handleConfirmBan}
                    onDelete={handleConfirmDelete}
                  />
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
                className="flex-1 flex-row items-center justify-center gap-1.5"
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <UserCheck size={15} color={colors.primaryForeground} />
                )}
                <Text className="font-bold">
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

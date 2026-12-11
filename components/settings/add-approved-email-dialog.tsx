import * as Haptics from 'expo-haptics';
import { UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { RoleSelector } from '@/components/settings/role-selector';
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
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { ROLE_OPTIONS, useAuth, UserRole } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';
import { canAssignRole } from '@/lib/user-helpers';
import { supabase } from '@/utils/supabase';

type AddApprovedEmailDialogProps = {
  open: boolean;
  onClose: () => void;
  onAdded: () => Promise<void>;
};

export function AddApprovedEmailDialog({
  open,
  onClose,
  onAdded,
}: AddApprovedEmailDialogProps) {
  const { colors } = useAppTheme();
  const { showAlert } = useAlertDialog();
  const { role: callerRole } = useAuth();
  const [email, setEmail] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('editor');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();

  useEffect(() => {
    if (open) {
      setEmail('');
      setSelectedRole('editor');
      setNote('');
      resetKeyboardOffset();
    }
  }, [open, resetKeyboardOffset]);

  if (!open) return null;

  const assignableRoles = ROLE_OPTIONS.filter((opt) =>
    canAssignRole(callerRole, opt.value)
  );

  const handleSubmit = async () => {
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      showAlert({
        title: 'Invalid Email',
        description: 'Please enter a valid Google email address.',
        destructive: true,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.rpc('admin_upsert_user_access', {
        target_email: cleaned,
        target_role: selectedRole,
        target_status: 'approved',
        target_note: note.trim(),
      });

      if (error) throw error;

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await onAdded();
      onClose();
    } catch (error) {
      console.warn('Failed to pre-approve email:', error);
      const message =
        error instanceof Error ? error.message : 'Could not approve this email address.';
      showAlert({
        title: 'Approval Failed',
        description: message,
        destructive: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isSubmitting) onClose();
      }}
    >
      <DialogContent className="max-h-full w-[92vw] max-w-md border-0 bg-transparent p-0 shadow-none">
        <Animated.View
          style={animatedDialogStyle}
          className="max-h-[85vh] gap-4 rounded-lg border border-border bg-background p-6 shadow-lg"
        >
          <DialogHeader>
            <DialogTitle>Pre-Approve Email</DialogTitle>
            <DialogDescription>
              Approve a Google email address and assign a role before they sign in.
            </DialogDescription>
          </DialogHeader>

          <ScrollView
            className="max-h-full flex-shrink"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            <View className="gap-4 pr-0.5">
              <View className="gap-1.5">
                <Label nativeID="preapprove-email-label">Google Email</Label>
                <Input
                  aria-labelledby="preapprove-email-label"
                  placeholder="name@gmail.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={email}
                  onChangeText={setEmail}
                  editable={!isSubmitting}
                />
              </View>

              <View className="gap-2">
                <Label>Role</Label>
                <RoleSelector
                  selectedRole={selectedRole}
                  onSelectRole={setSelectedRole}
                  options={assignableRoles}
                  disabled={isSubmitting}
                />
              </View>

              <View className="gap-1.5">
                <Label nativeID="preapprove-note-label">Note (Optional)</Label>
                <Input
                  aria-labelledby="preapprove-note-label"
                  placeholder="e.g., Team member, Store staff..."
                  value={note}
                  onChangeText={setNote}
                  editable={!isSubmitting}
                />
              </View>
            </View>
          </ScrollView>

          <DialogFooter className="flex-row gap-2.5 pt-1">
            <Button
              variant="outline"
              disabled={isSubmitting}
              onPress={onClose}
              className="flex-1"
            >
              <Text>Cancel</Text>
            </Button>
            <Button
              disabled={isSubmitting}
              onPress={handleSubmit}
              className="flex-1 flex-row items-center justify-center gap-1.5"
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <UserPlus size={15} color={colors.primaryForeground} />
              )}
              <Text className="font-bold">Approve</Text>
            </Button>
          </DialogFooter>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

import * as Haptics from 'expo-haptics';
import { CheckCircle2, UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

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
import { ROLE_OPTIONS, ROLE_RANK, useAuth, UserRole } from '@/context/auth-context';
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
  const { showAlert } = useAlertDialog();
  const { role: callerRole } = useAuth();
  const [email, setEmail] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('editor');
  const [note, setNote] = useState('');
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
    if (open) {
      setEmail('');
      setSelectedRole('editor');
      setNote('');
      keyboardOffset.value = 0;
    }
  }, [open, keyboardOffset]);

  if (!open) return null;

  const callerRank = callerRole ? ROLE_RANK[callerRole] : 0;
  const assignableRoles = ROLE_OPTIONS.filter((opt) => {
    if (opt.value === 'owner') return callerRole === 'owner';
    if (callerRole === 'owner') return true;
    return ROLE_RANK[opt.value] <= callerRank;
  });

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
                <View className="gap-2">
                  {assignableRoles.map((option) => {
                    const selected = selectedRole === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        disabled={isSubmitting}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setSelectedRole(option.value);
                        }}
                        className={`rounded-xl border px-3.5 py-2.5 active:opacity-80 ${
                          selected
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : 'border-border bg-card'
                        }`}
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
              className="flex-1 flex-row items-center justify-center gap-1.5 bg-emerald-500 active:bg-emerald-600"
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#000000" />
              ) : (
                <UserPlus size={15} color="#000000" />
              )}
              <Text className="font-bold text-black">Approve</Text>
            </Button>
          </DialogFooter>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

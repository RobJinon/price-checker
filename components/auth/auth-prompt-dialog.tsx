import * as Haptics from 'expo-haptics';
import { ArrowLeftRight, Ban, Clock, Lock, RefreshCw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { GoogleIcon } from '@/components/auth/google-icon';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';

export function AuthPromptDialog() {
  const { colors } = useAppTheme();
  const {
    user,
    isAuthenticated,
    isApproved,
    isBanned,
    isCheckingApproval,
    isSigningIn,
    authPrompt,
    closeAuthPrompt,
    signInWithGoogle,
    refreshApproval,
  } = useAuth();
  const [checkedPending, setCheckedPending] = useState(false);

  useEffect(() => {
    if (!authPrompt.open) {
      setCheckedPending(false);
    }
  }, [authPrompt.open]);

  if (!authPrompt.open) return null;

  const isAccountBanned = authPrompt.mode === 'banned' || (isAuthenticated && isBanned);
  const isPendingApproval = !isAccountBanned && isAuthenticated && !isApproved;

  const handleCheckStatus = async () => {
    setCheckedPending(false);
    const approved = await refreshApproval();
    if (approved) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setCheckedPending(true);
    }
  };

  const guestDescription = authPrompt.feature
    ? `Sign in with your Google account to ${authPrompt.feature}. As a guest, you can still scan barcodes, browse products and stores, and use your cart.`
    : 'Sign in with your Google account to add, edit, or delete products, stores, and prices. As a guest, you can still scan barcodes, browse prices, and use your cart.';

  const pendingDescription = authPrompt.feature
    ? `Your account${user?.email ? ` (${user.email})` : ''} is signed in, but needs approval before you can ${authPrompt.feature}. You can still scan barcodes, browse prices, and use your cart.`
    : `Your account${user?.email ? ` (${user.email})` : ''} is signed in, but needs approval before you can add, edit, or delete products, stores, and prices.`;

  const bannedDescription =
    'Your account has been banned. Please contact support to request an unban. You can still scan barcodes, browse prices, and use your cart as a guest.';

  return (
    <Dialog
      open={authPrompt.open}
      onOpenChange={(open) => {
        if (!open && !isSigningIn && !isCheckingApproval) {
          closeAuthPrompt();
        }
      }}
    >
      <DialogContent className="w-[90vw] max-w-sm">
        <DialogHeader className="items-center gap-3">
          <View
            className={`h-12 w-12 items-center justify-center rounded-full ${
              isAccountBanned
                ? 'bg-destructive/15'
                : isPendingApproval
                  ? 'bg-amber-500/15'
                  : 'bg-primary/15'
            }`}
          >
            {isAccountBanned ? (
              <Ban size={22} color="#ef4444" />
            ) : isPendingApproval ? (
              <Clock size={22} color="#f59e0b" />
            ) : (
              <Lock size={22} color={colors.brandText} />
            )}
          </View>
          <DialogTitle className="text-center">
            {isAccountBanned
              ? 'Account Banned'
              : isPendingApproval
                ? 'Pending Approval'
                : 'Sign in to Unlock'}
          </DialogTitle>
          <DialogDescription className="text-center leading-5">
            {isAccountBanned
              ? bannedDescription
              : isPendingApproval
                ? pendingDescription
                : guestDescription}
          </DialogDescription>
          {isPendingApproval && checkedPending && (
            <Text className="text-center text-xs font-medium text-amber-500">
              Still pending approval. Ask an admin to approve your email, then try again.
            </Text>
          )}
        </DialogHeader>

        <DialogFooter className="mt-2 flex-col gap-2">
          {isAccountBanned ? (
            <>
              <Button
                onPress={signInWithGoogle}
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
                  {isSigningIn ? 'Signing in...' : 'Login with Another Account'}
                </Text>
              </Button>
              <Button
                variant="outline"
                disabled={isSigningIn}
                onPress={closeAuthPrompt}
                className="w-full"
              >
                <Text>Go Back</Text>
              </Button>
            </>
          ) : isPendingApproval ? (
            <>
              <Button
                variant="outline"
                onPress={handleCheckStatus}
                disabled={isCheckingApproval || isSigningIn}
                className="w-full flex-row items-center justify-center gap-2"
              >
                {isCheckingApproval ? (
                  <ActivityIndicator size="small" color="#f59e0b" />
                ) : (
                  <RefreshCw size={15} color="#f59e0b" />
                )}
                <Text className="font-semibold">
                  {isCheckingApproval ? 'Checking...' : 'Check Approval Status'}
                </Text>
              </Button>

              <Button
                variant="secondary"
                onPress={signInWithGoogle}
                disabled={isCheckingApproval || isSigningIn}
                className="w-full flex-row items-center justify-center gap-2"
              >
                {isSigningIn ? (
                  <ActivityIndicator size="small" color={colors.brandText} />
                ) : (
                  <ArrowLeftRight size={15} color={colors.mutedForeground} />
                )}
                <Text className="font-semibold">
                  {isSigningIn ? 'Switching...' : 'Switch User'}
                </Text>
              </Button>

              <Button
                variant="ghost"
                disabled={isCheckingApproval || isSigningIn}
                onPress={closeAuthPrompt}
                className="w-full"
              >
                <Text className="text-muted-foreground">Close</Text>
              </Button>
            </>
          ) : (
            <>
              <Button
                onPress={signInWithGoogle}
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

              <Button
                variant="ghost"
                disabled={isSigningIn}
                onPress={closeAuthPrompt}
                className="w-full"
              >
                <Text className="text-muted-foreground">Continue as Guest</Text>
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

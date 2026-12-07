import { Lock } from 'lucide-react-native';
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

export function AuthPromptDialog() {
  const { authPrompt, closeAuthPrompt, signInWithGoogle, isSigningIn } = useAuth();

  if (!authPrompt.open) return null;

  const description = authPrompt.feature
    ? `Sign in with your Google account to ${authPrompt.feature}. As a guest, you can still scan barcodes, browse products and stores, and use your cart.`
    : 'Sign in with your Google account to add, edit, or delete products, stores, and prices. As a guest, you can still scan barcodes, browse prices, and use your cart.';

  return (
    <Dialog
      open={authPrompt.open}
      onOpenChange={(open) => {
        if (!open && !isSigningIn) {
          closeAuthPrompt();
        }
      }}
    >
      <DialogContent className="w-[90vw] max-w-sm">
        <DialogHeader className="items-center gap-3">
          <View className="h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15">
            <Lock size={22} color="#10b981" />
          </View>
          <DialogTitle className="text-center">Sign in to Unlock</DialogTitle>
          <DialogDescription className="text-center leading-5">
            {description}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-2 flex-col gap-2">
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

          <Button
            variant="ghost"
            disabled={isSigningIn}
            onPress={closeAuthPrompt}
            className="w-full"
          >
            <Text className="text-muted-foreground">Continue as Guest</Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

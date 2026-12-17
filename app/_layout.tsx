import '@/global.css';

import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthPromptDialog } from '@/components/auth/auth-prompt-dialog';
import { AppUpdateDialog } from '@/components/updates/app-update-dialog';
import { AlertDialogProvider } from '@/context/alert-dialog-context';
import { AppUpdateProvider } from '@/context/app-update-context';
import { AuthProvider } from '@/context/auth-context';
import { CartProvider } from '@/context/cart-context';
import { NotesProvider } from '@/context/notes-context';
import { NotificationsProvider } from '@/context/notifications-context';
import { ProductsProvider } from '@/context/products-context';
import { AppThemeProvider, useAppTheme } from '@/context/theme-context';
import { PortalHost } from '@rn-primitives/portal';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

function ThemedStatusBar() {
  const { isDark } = useAppTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppThemeProvider>
        <AlertDialogProvider>
          <AuthProvider>
            <NotificationsProvider>
              <NotesProvider>
                <ProductsProvider>
                  <CartProvider>
                    <AppUpdateProvider>
                      <ThemedStatusBar />
                      <Stack>
                        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
                        <Stack.Screen name="notes/share/[token]" options={{ headerShown: false }} />
                        <Stack.Screen name="notes/collab/[token]" options={{ headerShown: false }} />
                      </Stack>
                      <AuthPromptDialog />
                      <AppUpdateDialog />
                      <PortalHost />
                    </AppUpdateProvider>
                  </CartProvider>
                </ProductsProvider>
              </NotesProvider>
            </NotificationsProvider>
          </AuthProvider>
        </AlertDialogProvider>
      </AppThemeProvider>
    </GestureHandlerRootView>
  );
}

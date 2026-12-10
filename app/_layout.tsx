import '@/global.css';

import { NAV_THEME } from '@/lib/theme';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider } from 'expo-router/react-navigation';
import { AuthPromptDialog } from '@/components/auth/auth-prompt-dialog';
import { AlertDialogProvider } from '@/context/alert-dialog-context';
import { AuthProvider } from '@/context/auth-context';
import { CartProvider } from '@/context/cart-context';
import { NotificationsProvider } from '@/context/notifications-context';
import { ProductsProvider } from '@/context/products-context';
import { PortalHost } from '@rn-primitives/portal';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'nativewind';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export default function RootLayout() {
  const { colorScheme } = useColorScheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={NAV_THEME[colorScheme ?? 'light']}>
        <AlertDialogProvider>
          <AuthProvider>
            <NotificationsProvider>
              <ProductsProvider>
                <CartProvider>
                  <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
                  <Stack>
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
                  </Stack>
                  <AuthPromptDialog />
                  <PortalHost />
                </CartProvider>
              </ProductsProvider>
            </NotificationsProvider>
          </AuthProvider>
        </AlertDialogProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

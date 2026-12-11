import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';

WebBrowser.maybeCompleteAuthSession();

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  useEffect(() => {
    const timer = setTimeout(() => {
      router.replace('/(tabs)');
    }, 300);

    return () => clearTimeout(timer);
  }, [router]);

  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background px-6">
      <ActivityIndicator size="large" color={colors.brandText} />
      <Text className="text-sm text-muted-foreground">Completing sign-in...</Text>
    </View>
  );
}

import { CheckCircle2, Lock, LogOut, Settings, ShieldCheck, User } from 'lucide-react-native';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleIcon } from '@/components/auth/google-icon';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/auth-context';

function getInitials(name?: string, email?: string): string {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function SettingsScreen() {
  const { user, isAuthenticated, isLoading, isSigningIn, signInWithGoogle, signOut } = useAuth();

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    'Google User';
  const avatarUrl =
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined);

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out',
      'Return to guest mode? You will still be able to scan barcodes, browse prices, and use your cart.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: () => {
            void signOut();
          },
        },
      ]
    );
  };

  const accessItems = [
    { label: 'Scan barcodes & compare prices', unlocked: true },
    { label: 'Use shopping cart & calculate totals', unlocked: true },
    { label: 'Browse saved products & stores', unlocked: true },
    { label: 'Add, edit & delete products, stores, and prices', unlocked: isAuthenticated },
  ];

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {/* Header */}
      <View className="border-b border-border px-4 py-3">
        <Text className="text-xl font-bold text-foreground">Settings</Text>
        <Text className="text-xs text-muted-foreground">
          Account & app configuration
        </Text>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 p-4 pb-8"
        showsVerticalScrollIndicator={false}
      >
        {/* Account Card */}
        <Card className="gap-4 py-5">
          <CardHeader className="px-5">
            <View className="flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Account</CardTitle>
              <Badge
                variant={isAuthenticated ? 'default' : 'secondary'}
                className={isAuthenticated ? 'bg-emerald-500/15' : undefined}
              >
                <Text
                  className={
                    isAuthenticated
                      ? 'text-xs font-semibold text-emerald-500'
                      : 'text-xs font-medium text-muted-foreground'
                  }
                >
                  {isAuthenticated ? 'Full Access' : 'Guest Mode'}
                </Text>
              </Badge>
            </View>
            <CardDescription>
              {isAuthenticated
                ? 'Signed in with Google. All catalog management features are unlocked.'
                : 'Sign in with Google to add, edit, and delete products, stores, and prices.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="gap-4 px-5">
            {isLoading ? (
              <View className="items-center py-4">
                <ActivityIndicator size="small" color="#10b981" />
              </View>
            ) : isAuthenticated && user ? (
              <>
                <View className="flex-row items-center gap-3">
                  <Avatar alt={displayName} className="size-12 border border-border">
                    {avatarUrl ? <AvatarImage source={{ uri: avatarUrl }} /> : null}
                    <AvatarFallback>
                      <Text className="text-sm font-bold text-foreground">
                        {getInitials(displayName, user.email)}
                      </Text>
                    </AvatarFallback>
                  </Avatar>

                  <View className="flex-1">
                    <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                      {displayName}
                    </Text>
                    {Boolean(user.email) && (
                      <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                        {user.email}
                      </Text>
                    )}
                  </View>
                </View>

                <Separator />

                <Button
                  variant="outline"
                  onPress={handleSignOut}
                  className="w-full flex-row items-center justify-center gap-2"
                >
                  <LogOut size={16} color="#ef4444" />
                  <Text className="font-semibold text-destructive">Sign Out</Text>
                </Button>
              </>
            ) : (
              <>
                <View className="flex-row items-center gap-3 rounded-xl border border-border bg-secondary/40 p-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-secondary">
                    <User size={18} color="#71717a" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-foreground">
                      Browsing as Guest
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      Scanner, cart, and read-only catalog access
                    </Text>
                  </View>
                </View>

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
              </>
            )}
          </CardContent>
        </Card>

        {/* Feature Access Summary */}
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <View className="flex-row items-center gap-2">
              <ShieldCheck size={16} color="#10b981" />
              <CardTitle className="text-base">Feature Access</CardTitle>
            </View>
          </CardHeader>
          <CardContent className="gap-2.5 px-5">
            {accessItems.map((item) => (
              <View key={item.label} className="flex-row items-center gap-2.5">
                {item.unlocked ? (
                  <CheckCircle2 size={16} color="#10b981" />
                ) : (
                  <Lock size={15} color="#71717a" />
                )}
                <Text
                  className={
                    item.unlocked
                      ? 'flex-1 text-sm text-foreground'
                      : 'flex-1 text-sm text-muted-foreground'
                  }
                >
                  {item.label}
                </Text>
              </View>
            ))}
          </CardContent>
        </Card>

        {/* Upcoming Preferences */}
        <Card className="gap-2 py-5">
          <CardContent className="flex-row items-center gap-3 px-5">
            <View className="h-10 w-10 items-center justify-center rounded-full bg-secondary">
              <Settings size={18} color="#71717a" />
            </View>
            <View className="flex-1">
              <Text className="text-sm font-semibold text-foreground">
                More Preferences Coming Soon
              </Text>
              <Text className="text-xs leading-5 text-muted-foreground">
                Default currency and scanner behavior controls will live here.
              </Text>
            </View>
          </CardContent>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

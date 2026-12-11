import { Tabs } from 'expo-router';
import { Groceries, ScanBarcode, Settings, ShoppingCart, Store } from 'lucide-react-native';
import { View } from 'react-native';

import { useCart } from '@/context/cart-context';
import { useNotifications } from '@/context/notifications-context';
import { useAppTheme } from '@/context/theme-context';
import { getContrastRatio, hexToRgb } from '@/lib/theme-helpers';

export default function TabLayout() {
  const { isDark, colors } = useAppTheme();
  const primaryCardContrast = getContrastRatio(
    hexToRgb(colors.primary),
    hexToRgb(colors.card)
  );
  // Prefer the vibrant primary color for tab icons/labels when clearly legible; fall back to brandText for very bright/dark extremes.
  const activeColor = primaryCardContrast >= 2.3 ? colors.primary : colors.brandText;
  const inactiveColor = isDark ? colors.mutedForeground : '#9ca3af';

  const { totalItemsCount } = useCart();
  const { pendingUsersCount } = useNotifications();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
        tabBarActiveBackgroundColor: 'transparent',
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarItemStyle: {
          borderRadius: 12,
          marginHorizontal: 2,
          marginVertical: 4,
        },
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          height: 68,
          overflow: 'visible',
        },
      }}
    >
      <Tabs.Screen
        name="cart"
        options={{
          title: 'Cart',
          tabBarBadge: totalItemsCount > 0 ? totalItemsCount : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <ShoppingCart
              size={size}
              color={color}
              strokeWidth={focused ? 2.4 : 1.75}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Products',
          tabBarIcon: ({ color, size, focused }) => (
            <Groceries
              color={color}
              size={size}
              strokeWidth={focused ? 2.4 : 1.75}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: 'Scanner',
          tabBarActiveBackgroundColor: 'transparent',
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
            marginTop: 4,
          },
          tabBarIcon: ({ focused }) => (
            <View
              style={{ borderColor: colors.card }}
              className={`-mt-5 h-16 w-16 items-center justify-center rounded-full border-4 ${
                focused
                  ? 'bg-primary shadow-lg shadow-primary/40'
                  : 'bg-secondary shadow-sm'
              }`}
            >
              <ScanBarcode
                color={focused ? colors.primaryForeground : inactiveColor}
                size={32}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="stores"
        options={{
          title: 'Stores',
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Store
              size={size}
              color={color}
              strokeWidth={focused ? 2.4 : 1.75}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarBadge: pendingUsersCount > 0 ? pendingUsersCount : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Settings
              size={size}
              color={color}
              strokeWidth={focused ? 2.4 : 1.75}
            />
          ),
        }}
      />
    </Tabs>
  );
}
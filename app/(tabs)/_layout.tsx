import { Tabs } from 'expo-router';
import { Package, ScanBarcode, Settings, ShoppingCart, Store } from 'lucide-react-native';
import { View } from 'react-native';

import { useCart } from '@/context/cart-context';
import { useNotifications } from '@/context/notifications-context';
import { useAppTheme } from '@/context/theme-context';

export default function TabLayout() {
  const { colors } = useAppTheme();
  const activeColor = colors.brandText;
  const inactiveColor = colors.mutedForeground;

  const { totalItemsCount } = useCart();
  const { pendingUsersCount } = useNotifications();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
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
          tabBarIcon: ({ color, size }) => (
            <ShoppingCart size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Products',
          tabBarIcon: ({ color, size }) => <Package color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: 'Scanner',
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
          tabBarIcon: ({ color, size }) => <Store size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarBadge: pendingUsersCount > 0 ? pendingUsersCount : undefined,
          tabBarIcon: ({ color, size }) => <Settings size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
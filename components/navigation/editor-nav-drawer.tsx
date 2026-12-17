import * as Haptics from 'expo-haptics';
import {
  Groceries,
  Pin,
  ScanBarcode,
  Settings,
  ShoppingCart,
  Store,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import {
  OVERFLOW_TAB_DESTINATIONS,
  OverflowTabDestination,
  PrimaryTabName,
} from '@/constants/tab-destinations';
import { useCart } from '@/context/cart-context';
import { useNotes } from '@/context/notes-context';
import { useNotifications } from '@/context/notifications-context';
import { useAppTheme } from '@/context/theme-context';
import { getContrastRatio, hexToRgb } from '@/lib/theme-helpers';

type EditorNavDrawerProps = {
  open: boolean;
  noteTitle: string;
  onClose: () => void;
  onNavigatePrimary: (routeName: PrimaryTabName) => void;
  onNavigateOverflow: (destination: OverflowTabDestination) => void;
};

type EditorNavDrawerContentProps = Omit<EditorNavDrawerProps, 'open'>;

function formatBadgeCount(count: number | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > 99 ? '99+' : String(count);
}

export function EditorNavDrawer({ open, ...rest }: EditorNavDrawerProps) {
  if (!open) return null;
  return <EditorNavDrawerContent {...rest} />;
}

function EditorNavDrawerContent({
  noteTitle,
  onClose,
  onNavigatePrimary,
  onNavigateOverflow,
}: EditorNavDrawerContentProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const { totalItemsCount } = useCart();
  const { pendingUsersCount } = useNotifications();
  const { pendingInvitesCount } = useNotes();

  const dragY = useSharedValue(0);
  const dismissedRef = useRef(false);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
    };
  }, []);

  const swipeDownGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY([8, 999])
        .failOffsetX([-24, 24])
        .onUpdate((e) => {
          if (dismissedRef.current) return;
          dragY.value = e.translationY > 0 ? e.translationY : 0;
        })
        .onEnd((e) => {
          if (dismissedRef.current) return;
          if (e.translationY > 65 || e.velocityY > 500) {
            dismissedRef.current = true;
            void Haptics.selectionAsync();
            dragY.value = withTiming(360, { duration: 150 });
            dismissTimerRef.current = setTimeout(() => {
              dismissTimerRef.current = null;
              onCloseRef.current();
            }, 150);
            return;
          }
          dragY.value = withSpring(0, { damping: 20, stiffness: 280 });
        })
        .onFinalize(() => {
          if (!dismissedRef.current) {
            dragY.value = withSpring(0, { damping: 20, stiffness: 280 });
          }
        }),
    [dragY]
  );

  const dragAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }],
  }));

  const primaryCardContrast = getContrastRatio(hexToRgb(colors.primary), hexToRgb(colors.card));
  const activeColor = primaryCardContrast >= 2.3 ? colors.primary : colors.brandText;
  const inactiveColor = isDark ? colors.mutedForeground : '#9ca3af';

  const primaryTabs: Array<{
    name: PrimaryTabName;
    label: string;
    badge?: number;
    isScanner?: boolean;
  }> = [
    { name: 'cart', label: 'Cart', badge: totalItemsCount },
    { name: 'products', label: 'Products' },
    { name: 'index', label: 'Scanner', isScanner: true },
    { name: 'stores', label: 'Stores' },
    { name: 'settings', label: 'Settings', badge: pendingUsersCount },
  ];

  const renderPrimaryIcon = (name: PrimaryTabName) => {
    switch (name) {
      case 'cart':
        return <ShoppingCart size={24} color={inactiveColor} strokeWidth={1.75} />;
      case 'products':
        return <Groceries size={24} color={inactiveColor} strokeWidth={1.75} />;
      case 'index':
        return (
          <View
            style={{ borderColor: colors.card }}
            className="-mt-5 h-16 w-16 items-center justify-center rounded-full border-4 bg-secondary shadow-sm"
          >
            <ScanBarcode color={inactiveColor} size={32} />
          </View>
        );
      case 'stores':
        return <Store size={24} color={inactiveColor} strokeWidth={1.75} />;
      case 'settings':
        return <Settings size={24} color={inactiveColor} strokeWidth={1.75} />;
    }
  };

  const resolveOverflowBadge = (dest: OverflowTabDestination): number | undefined => {
    if (dest.routeName === 'notes' && pendingInvitesCount > 0) {
      return pendingInvitesCount;
    }
    return undefined;
  };

  const trimmedTitle = noteTitle.trim() || 'Untitled';

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 40 }]} className="justify-end">
      {/* Dimmed Backdrop */}
      <Animated.View
        entering={FadeIn.duration(160)}
        style={StyleSheet.absoluteFill}
        className="bg-black/50"
      >
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close navigation drawer"
          className="flex-1"
        />
      </Animated.View>

      {/* Slide-Up Navigation Drawer */}
      <Animated.View entering={SlideInDown.duration(220)} className="w-full">
        <Animated.View
          style={[
            dragAnimatedStyle,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 10),
            },
          ]}
          className="w-full overflow-hidden rounded-t-3xl border-t shadow-2xl"
        >
          {/* Swipe-Down Handle + Active Note Context Pill */}
          <GestureDetector gesture={swipeDownGesture}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Swipe down to hide navigation"
              className="items-center px-4 pb-2 pt-2.5 active:opacity-80"
            >
              <View
                style={{ backgroundColor: colors.border }}
                className="mb-2 h-1 w-10 rounded-full"
              />
              <View className="max-w-full flex-row items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1">
                <Pin size={11} color={colors.brandText} />
                <Text
                  className="shrink text-[11px] leading-4 text-brand-text"
                  numberOfLines={1}
                >
                  &ldquo;{trimmedTitle}&rdquo; stays open when switching tabs
                </Text>
              </View>
            </Pressable>
          </GestureDetector>

          {/* Primary 5 Tabs Row (with clear margin above raised Scanner FAB) */}
          <View className="mt-4 flex-row items-end px-1 pb-1.5">
            {primaryTabs.map((tab) => {
              const badgeText = formatBadgeCount(tab.badge);
              return (
                <Pressable
                  key={tab.name}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onNavigatePrimary(tab.name);
                  }}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.label}
                  className="flex-1 items-center justify-end py-1 active:opacity-75"
                >
                  <View className="relative items-center justify-center">
                    {renderPrimaryIcon(tab.name)}
                    {!tab.isScanner && badgeText ? (
                      <View className="absolute -right-2.5 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1">
                        <Text className="text-[10px] font-bold leading-none text-white">
                          {badgeText}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={{
                      color: inactiveColor,
                      marginTop: tab.isScanner ? 4 : 3,
                    }}
                    className="text-[11px] leading-tight"
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* More Features Overflow Section (Matches ExpandableTabBar 5-Column Scale) */}
          <View
            style={{ borderTopColor: colors.border }}
            className="mt-1 border-t px-1 pb-1.5 pt-2.5"
          >
            <View className="mb-1.5 flex-row items-center justify-between px-3">
              <Text
                style={{ color: colors.mutedForeground }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                More Features
              </Text>
              <Text
                style={{ color: colors.brandText }}
                className="text-[10px]"
              >
                Tap Lists &amp; Notes to close editor
              </Text>
            </View>

            <View className="flex-row flex-wrap items-start">
              {OVERFLOW_TAB_DESTINATIONS.map((destination) => {
                const IconComponent = destination.icon;
                const isCurrentNotes = destination.routeName === 'notes';
                const tintColor = isCurrentNotes ? activeColor : inactiveColor;
                const badgeText = formatBadgeCount(resolveOverflowBadge(destination));

                return (
                  <Pressable
                    key={destination.routeName}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onNavigateOverflow(destination);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isCurrentNotes }}
                    accessibilityLabel={destination.label}
                    style={{ backgroundColor: 'transparent' }}
                    className="w-[20%] items-center justify-center py-2 active:opacity-75"
                  >
                    <View className="relative items-center justify-center">
                      <IconComponent
                        size={24}
                        color={tintColor}
                        strokeWidth={isCurrentNotes ? 2.4 : 1.75}
                      />
                      {badgeText ? (
                        <View className="absolute -right-2.5 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1">
                          <Text className="text-[10px] font-bold leading-none text-white">
                            {badgeText}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text
                      style={{ color: tintColor }}
                      className="mt-1 px-0.5 text-center text-[11px] leading-tight"
                      numberOfLines={2}
                    >
                      {destination.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

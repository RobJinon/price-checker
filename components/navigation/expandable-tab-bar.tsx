import * as Haptics from 'expo-haptics';
import type { Tabs } from 'expo-router';
import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import {
  OVERFLOW_TAB_DESTINATIONS,
  OverflowTabDestination,
  PRIMARY_TAB_NAMES,
} from '@/constants/tab-destinations';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import { getContrastRatio, hexToRgb } from '@/lib/theme-helpers';

const PRIMARY_TAB_SET = new Set<string>(PRIMARY_TAB_NAMES);
const TRAY_ROW_HEIGHT = 82;
const TRAY_HEADER_HEIGHT = 28;
const TRAY_VERTICAL_PADDING = 16;

// Raised Scanner FAB (-mt-5 h-16 inside py-1) protrudes 16px above the navbar top border.
// Keep a clean 6px air gap between the Scanner FAB top edge and the minimal floating grab bar.
const SCANNER_FAB_PROTRUSION = 16;
const BAR_GAP_ABOVE_SCANNER = 6;
const FLOATING_BAR_BOTTOM_OFFSET = SCANNER_FAB_PROTRUSION + BAR_GAP_ABOVE_SCANNER;
const FLOATING_OVERLAY_HEIGHT = 54;

// Periodic fade-and-rise hint cadence while collapsed
const HINT_PEEK_INTERVAL_MS = 8000;
const HINT_INITIAL_DELAY_MS = 1200;
const HINT_PEEK_IN_MS = 320;
const HINT_PEEK_HOLD_MS = 2000;
const HINT_PEEK_OUT_MS = 320;

function formatBadgeCount(badge: number | string | undefined): string | null {
  if (badge === undefined || badge === null) return null;
  if (typeof badge === 'number') {
    if (badge <= 0) return null;
    return badge > 99 ? '99+' : String(badge);
  }
  const trimmed = badge.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type ExpoRouterTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export function ExpandableTabBar({ state, descriptors, navigation }: ExpoRouterTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const { pendingInvitesCount, activeOpenNoteId, requestResetToAll } = useNotes();

  const [isExpanded, setIsExpanded] = useState(false);
  const isExpandedRef = useRef(false);
  const dragStartProgressRef = useRef(0);
  const hasShownInitialPeekRef = useRef(false);

  const rowCount = Math.max(1, Math.ceil(OVERFLOW_TAB_DESTINATIONS.length / 5));
  const trayExpandedHeight = TRAY_HEADER_HEIGHT + rowCount * TRAY_ROW_HEIGHT + TRAY_VERTICAL_PADDING;
  const trayProgress = useSharedValue(0);
  const hintProgress = useSharedValue(0);

  const activeRoute = state.routes[state.index];
  const activeRouteName = activeRoute?.name ?? '';

  const primaryCardContrast = getContrastRatio(hexToRgb(colors.primary), hexToRgb(colors.card));
  // Prefer the vibrant primary color for tab icons/labels when clearly legible; fall back to brandText at extremes.
  const activeColor = primaryCardContrast >= 2.3 ? colors.primary : colors.brandText;
  const inactiveColor = isDark ? colors.mutedForeground : '#9ca3af';

  const setTrayExpanded = useCallback(
    (next: boolean, withHaptic = true) => {
      if (isExpandedRef.current !== next && withHaptic) {
        void Haptics.selectionAsync();
      }
      isExpandedRef.current = next;
      setIsExpanded(next);
      trayProgress.value = withTiming(next ? 1 : 0, { duration: 220 });
    },
    [trayProgress]
  );

  // Collapse automatically when active route changes
  useEffect(() => {
    if (isExpandedRef.current) {
      setTrayExpanded(false, false);
    }
  }, [activeRouteName, setTrayExpanded]);

  const triggerHintPeek = useCallback(() => {
    if (isExpandedRef.current) return;
    cancelAnimation(hintProgress);
    hintProgress.value = withSequence(
      withTiming(1, { duration: HINT_PEEK_IN_MS, easing: Easing.out(Easing.cubic) }),
      withDelay(
        HINT_PEEK_HOLD_MS,
        withTiming(0, { duration: HINT_PEEK_OUT_MS, easing: Easing.inOut(Easing.cubic) })
      )
    );
  }, [hintProgress]);

  // Periodically animate the "Swipe up for more" hint every 8s while collapsed and app is active
  useEffect(() => {
    if (isExpanded) {
      cancelAnimation(hintProgress);
      hintProgress.value = withTiming(0, { duration: 150 });
      return;
    }

    let isAppActive = AppState.currentState === 'active';
    let initialTimeout: ReturnType<typeof setTimeout> | null = null;

    if (!hasShownInitialPeekRef.current) {
      hasShownInitialPeekRef.current = true;
      initialTimeout = setTimeout(() => {
        if (isAppActive && !isExpandedRef.current) {
          triggerHintPeek();
        }
      }, HINT_INITIAL_DELAY_MS);
    }

    const intervalId = setInterval(() => {
      if (isAppActive && !isExpandedRef.current) {
        triggerHintPeek();
      }
    }, HINT_PEEK_INTERVAL_MS);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      isAppActive = nextState === 'active';
      if (!isAppActive) {
        cancelAnimation(hintProgress);
        hintProgress.value = 0;
      }
    });

    return () => {
      if (initialTimeout) {
        clearTimeout(initialTimeout);
        initialTimeout = null;
      }
      clearInterval(intervalId);
      appStateSub.remove();
      cancelAnimation(hintProgress);
    };
  }, [isExpanded, hintProgress, triggerHintPeek]);

  // Collapse on Android hardware back button while expanded
  useEffect(() => {
    if (Platform.OS !== 'android' || !isExpanded) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setTrayExpanded(false);
      return true;
    });
    return () => sub.remove();
  }, [isExpanded, setTrayExpanded]);

  const buildSwipePanGesture = useCallback(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY([-10, 10])
        .failOffsetX([-20, 20])
        .onBegin(() => {
          dragStartProgressRef.current = isExpandedRef.current ? 1 : 0;
        })
        .onUpdate((event) => {
          const next = Math.max(
            0,
            Math.min(1, dragStartProgressRef.current - event.translationY / trayExpandedHeight)
          );
          trayProgress.value = next;
        })
        .onEnd((event) => {
          const shouldExpand =
            event.velocityY < -350 || (event.velocityY <= 350 && trayProgress.value > 0.35);
          setTrayExpanded(shouldExpand);
        }),
    [trayExpandedHeight, trayProgress, setTrayExpanded]
  );

  // Two distinct Gesture.Pan instances so the floating grab bar and solid navbar both swipe cleanly
  // while the empty transparent area to the left/right of the floating bar stays 100% pass-through.
  const handlePanGesture = useMemo(
    () => buildSwipePanGesture().hitSlop({ top: 20, bottom: 4, left: 32, right: 32 }),
    [buildSwipePanGesture]
  );
  const navbarPanGesture = useMemo(() => buildSwipePanGesture(), [buildSwipePanGesture]);

  const animatedTrayStyle = useAnimatedStyle(() => ({
    height: interpolate(trayProgress.value, [0, 1], [0, trayExpandedHeight]),
    opacity: interpolate(trayProgress.value, [0, 0.25, 1], [0, 0.4, 1]),
  }));

  const animatedHintLabelStyle = useAnimatedStyle(() => {
    const collapsedFactor = interpolate(trayProgress.value, [0, 0.15], [1, 0], 'clamp');
    return {
      opacity: hintProgress.value * collapsedFactor,
      transform: [{ translateY: interpolate(hintProgress.value, [0, 1], [6, 0]) }],
    };
  });

  const animatedBarLiftStyle = useAnimatedStyle(() => {
    const collapsedFactor = interpolate(trayProgress.value, [0, 0.15], [1, 0], 'clamp');
    const peek = hintProgress.value * collapsedFactor;
    return {
      transform: [{ translateY: interpolate(peek, [0, 1], [0, -2]) }],
    };
  });

  const animatedBarOpacityStyle = useAnimatedStyle(() => {
    const collapsedFactor = interpolate(trayProgress.value, [0, 0.15], [1, 0], 'clamp');
    const peek = hintProgress.value * collapsedFactor;
    return {
      opacity: interpolate(peek, [0, 1], [0.65, 1]),
    };
  });

  const primaryRoutes = useMemo(() => {
    const byName = new Map(state.routes.map((route) => [route.name, route]));
    return PRIMARY_TAB_NAMES.map((name) => byName.get(name)).filter(
      (route): route is (typeof state.routes)[number] => Boolean(route)
    );
  }, [state.routes]);

  const handleNavigateRoute = useCallback(
    (routeKey: string, routeName: string, isFocused: boolean) => {
      setTrayExpanded(false, false);

      const event = navigation.emit({
        type: 'tabPress',
        target: routeKey,
        canPreventDefault: true,
      });

      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(routeName);
      }
    },
    [navigation, setTrayExpanded]
  );

  const handleOverflowPress = useCallback(
    (destination: OverflowTabDestination) => {
      const targetRoute = state.routes.find((r) => r.name === destination.routeName);
      const isFocused = activeRouteName === destination.routeName;
      setTrayExpanded(false, false);
      void Haptics.selectionAsync();

      if (isFocused && destination.routeName === 'notes') {
        requestResetToAll();
        return;
      }

      if (targetRoute) {
        const event = navigation.emit({
          type: 'tabPress',
          target: targetRoute.key,
          canPreventDefault: true,
        });
        if (!isFocused && !event.defaultPrevented) {
          navigation.navigate(targetRoute.name);
        }
        return;
      }

      if (!isFocused) {
        navigation.navigate(destination.routeName as never);
      }
    },
    [activeRouteName, navigation, requestResetToAll, setTrayExpanded, state.routes]
  );

  const resolveOverflowBadgeCount = (dest: OverflowTabDestination): number => {
    if (dest.badgeKey === 'pendingNoteInvites') {
      return pendingInvitesCount;
    }
    return 0;
  };

  const hasActiveListWaiting = Boolean(activeOpenNoteId) && activeRouteName !== 'notes';

  const hasOverflowInviteDot = pendingInvitesCount > 0 && !isExpanded;
  const hasActiveListDot = !hasOverflowInviteDot && hasActiveListWaiting && !isExpanded;

  return (
    <View
      pointerEvents="box-none"
      style={{
        marginTop: -FLOATING_OVERLAY_HEIGHT,
        backgroundColor: 'transparent',
        zIndex: 20,
      }}
    >
      {/* Transparent floating handle overlay (kept inside real view bounds so Android touches never clip) */}
      <View
        pointerEvents="box-none"
        style={{
          height: FLOATING_OVERLAY_HEIGHT,
          paddingBottom: FLOATING_BAR_BOTTOM_OFFSET,
          justifyContent: 'flex-end',
          alignItems: 'center',
        }}
      >
        {/* Periodic animated hint label — hidden at rest, peeks every 8s while collapsed */}
        <Animated.View
          pointerEvents="none"
          style={[animatedHintLabelStyle, { marginBottom: -4 }]}
          className="px-2"
        >
          <Text
            style={{
              color: colors.mutedForeground,
              textShadowColor: isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.85)',
              textShadowOffset: { width: 0, height: 1 },
              textShadowRadius: 3,
            }}
            className="text-[10px] leading-4"
            numberOfLines={1}
          >
            Swipe up for more
          </Text>
        </Animated.View>

        {/* Minimal frameless floating grab bar (6px above the raised Scanner FAB) */}
        <GestureDetector gesture={handlePanGesture}>
          <Pressable
            onPress={() => setTrayExpanded(!isExpanded)}
            accessibilityRole="button"
            accessibilityLabel={isExpanded ? 'Collapse more features' : 'Expand more features'}
            hitSlop={{ top: 14, bottom: 4, left: 22, right: 22 }}
            style={{ paddingHorizontal: 10, paddingTop: 9, paddingBottom: 0, overflow: 'visible' }}
            className="items-center justify-center active:opacity-80"
          >
            <Animated.View
              style={[
                animatedBarLiftStyle,
                {
                  position: 'relative',
                  width: 36,
                  height: 4,
                  overflow: 'visible',
                },
              ]}
            >
              <Animated.View
                style={[
                  animatedBarOpacityStyle,
                  {
                    width: 36,
                    height: 4,
                    borderRadius: 999,
                    backgroundColor: colors.mutedForeground,
                  },
                ]}
              />
              {hasOverflowInviteDot ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -8,
                    right: -9,
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: '#ef4444',
                  }}
                />
              ) : hasActiveListDot ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -8,
                    right: -9,
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: colors.primary,
                  }}
                />
              ) : null}
            </Animated.View>
          </Pressable>
        </GestureDetector>
      </View>

      {/* Original Slim Bottom Navbar + Inline Swipe-Up Overflow Tray */}
      <GestureDetector gesture={navbarPanGesture}>
        <View
          style={{
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 6),
          }}
          className="border-t"
        >
          {/* Primary 5 Tabs Row */}
        <View className="flex-row items-end px-1 pb-1">
          {primaryRoutes.map((route) => {
            if (!PRIMARY_TAB_SET.has(route.name)) return null;
            const descriptor = descriptors[route.key];
            const options = descriptor?.options ?? {};
            const isFocused = activeRouteName === route.name;
            const isScanner = route.name === 'index';
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : typeof options.title === 'string'
                  ? options.title
                  : route.name;
            const tintColor = isFocused ? activeColor : inactiveColor;
            const badgeText = formatBadgeCount(options.tabBarBadge);

            return (
              <Pressable
                key={route.key}
                onPress={() => handleNavigateRoute(route.key, route.name, isFocused)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                className="flex-1 items-center justify-end py-1 active:opacity-75"
              >
                <View className="relative items-center justify-center">
                  {options.tabBarIcon
                    ? options.tabBarIcon({
                        focused: isFocused,
                        color: tintColor,
                        size: 24,
                      })
                    : null}
                  {!isScanner && badgeText ? (
                    <View className="absolute -right-2.5 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1">
                      <Text className="text-[10px] font-bold leading-none text-white">
                        {badgeText}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text
                  style={{
                    color: tintColor,
                    marginTop: isScanner ? 4 : 3,
                  }}
                  className="text-[11px] font-semibold leading-tight"
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Expandable Swipe-Up Overflow Tray (Same 5-Column Icon Scale & Transparent Active Background) */}
        <Animated.View
          style={[
            animatedTrayStyle,
            {
              borderTopColor: colors.border,
              borderTopWidth: isExpanded ? 1 : 0,
            },
          ]}
          className="overflow-hidden"
          pointerEvents={isExpanded ? 'auto' : 'none'}
        >
          <View className="px-1 pb-2 pt-2.5">
            <View className="mb-1.5 flex-row items-center justify-between px-3">
              <Text
                style={{ color: colors.mutedForeground }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                More Features
              </Text>
              <Text
                style={{ color: colors.mutedForeground }}
                className="text-[10px]"
              >
                Swipe down to close
              </Text>
            </View>

            <View className="flex-row flex-wrap items-start">
              {OVERFLOW_TAB_DESTINATIONS.map((destination) => {
                const IconComponent = destination.icon;
                const isFocused = activeRouteName === destination.routeName;
                const tintColor = isFocused ? activeColor : inactiveColor;
                const badgeText = formatBadgeCount(resolveOverflowBadgeCount(destination));

                return (
                  <Pressable
                    key={destination.routeName}
                    onPress={() => handleOverflowPress(destination)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isFocused }}
                    accessibilityLabel={destination.label}
                    style={{ backgroundColor: 'transparent' }}
                    className="w-[20%] items-center justify-center py-2 active:opacity-75"
                  >
                    <View className="relative items-center justify-center">
                      <IconComponent
                        size={24}
                        color={tintColor}
                        strokeWidth={isFocused ? 2.4 : 1.75}
                      />
                      {badgeText ? (
                        <View className="absolute -right-2.5 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1">
                          <Text className="text-[10px] font-bold leading-none text-white">
                            {badgeText}
                          </Text>
                        </View>
                      ) : destination.routeName === 'notes' && hasActiveListWaiting ? (
                        <View
                          style={{
                            backgroundColor: colors.primary,
                            borderColor: colors.card,
                          }}
                          className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full border-2"
                        />
                      ) : null}
                    </View>
                    <Text
                      style={{ color: tintColor }}
                      className="mt-1 px-0.5 text-center text-[11px] leading-tight"
                      numberOfLines={2}
                    >
                      {destination.label}
                    </Text>
                    {destination.routeName === 'notes' && hasActiveListWaiting ? (
                      <View className="mt-0.5 rounded-full bg-primary/15 px-2 py-0.5">
                        <Text className="text-[9px] leading-3 text-brand-text">Open</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

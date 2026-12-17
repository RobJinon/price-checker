import { Portal } from '@rn-primitives/portal';
import * as Haptics from 'expo-haptics';
import { CheckCircle2, Info, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';

export type NotesToastTone = 'default' | 'success' | 'destructive';

export type NotesToastPayload = {
  id: number;
  message: string;
  tone?: NotesToastTone;
  actionLabel?: string;
  onAction?: () => void;
};

type NotesToastProps = {
  toast: NotesToastPayload | null;
  onDismiss: () => void;
};

type ToastBannerProps = {
  toast: NotesToastPayload;
  onDismiss: () => void;
};

function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  const { colors } = useAppTheme();

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const dragOpacity = useSharedValue(1);

  const [isDismissing, setIsDismissing] = useState(false);
  const dismissedRef = useRef(false);
  const lockedAxisRef = useRef<'none' | 'x' | 'y'>('none');
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
    };
  }, []);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(8)
        .onBegin(() => {
          lockedAxisRef.current = 'none';
        })
        .onUpdate((e) => {
          if (dismissedRef.current) return;

          if (lockedAxisRef.current === 'none') {
            if (Math.abs(e.translationX) > 6 || Math.abs(e.translationY) > 6) {
              lockedAxisRef.current =
                Math.abs(e.translationX) >= Math.abs(e.translationY) ? 'x' : 'y';
            } else {
              return;
            }
          }

          if (lockedAxisRef.current === 'x') {
            translateX.value = e.translationX;
            translateY.value = 0;
            dragOpacity.value = Math.max(0.25, 1 - Math.abs(e.translationX) / 220);
          } else {
            translateX.value = 0;
            const clampedY =
              e.translationY <= 0 ? e.translationY : Math.min(14, e.translationY * 0.2);
            translateY.value = clampedY;
            dragOpacity.value =
              clampedY < 0 ? Math.max(0.25, 1 - Math.abs(clampedY) / 90) : 1;
          }
        })
        .onEnd((e) => {
          if (dismissedRef.current) return;

          const axis = lockedAxisRef.current;
          const shouldDismissX =
            axis === 'x' && (Math.abs(e.translationX) > 65 || Math.abs(e.velocityX) > 500);
          const shouldDismissY =
            axis === 'y' && (e.translationY < -24 || e.velocityY < -350);

          if (shouldDismissX || shouldDismissY) {
            dismissedRef.current = true;
            setIsDismissing(true);
            void Haptics.selectionAsync();

            if (shouldDismissX) {
              const direction =
                e.translationX !== 0
                  ? e.translationX > 0
                    ? 1
                    : -1
                  : e.velocityX >= 0
                    ? 1
                    : -1;
              translateX.value = withTiming(direction * 360, { duration: 140 });
            } else {
              translateY.value = withTiming(-110, { duration: 140 });
            }
            dragOpacity.value = withTiming(0, { duration: 130 });

            dismissTimerRef.current = setTimeout(() => {
              dismissTimerRef.current = null;
              onDismissRef.current();
            }, 140);
            return;
          }

          translateX.value = withSpring(0, { damping: 20, stiffness: 280 });
          translateY.value = withSpring(0, { damping: 20, stiffness: 280 });
          dragOpacity.value = withTiming(1, { duration: 140 });
        })
        .onFinalize(() => {
          lockedAxisRef.current = 'none';
          if (!dismissedRef.current) {
            translateX.value = withSpring(0, { damping: 20, stiffness: 280 });
            translateY.value = withSpring(0, { damping: 20, stiffness: 280 });
            dragOpacity.value = withTiming(1, { duration: 140 });
          }
        }),
    [dragOpacity, translateX, translateY]
  );

  const swipeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
    opacity: dragOpacity.value,
  }));

  const tone = toast.tone ?? 'default';
  const IconComponent =
    tone === 'destructive' ? Trash2 : tone === 'success' ? CheckCircle2 : Info;
  const iconColor =
    tone === 'destructive'
      ? '#ef4444'
      : tone === 'success'
        ? '#10b981'
        : colors.brandText;

  return (
    <Animated.View
      entering={FadeInUp.duration(180)}
      pointerEvents={isDismissing ? 'none' : 'box-none'}
      className="w-full max-w-md"
    >
      <GestureDetector gesture={panGesture}>
        <Animated.View
          pointerEvents={isDismissing ? 'none' : 'auto'}
          style={[
            {
              backgroundColor: colors.card,
              borderColor: tone === 'destructive' ? '#ef444466' : colors.border,
            },
            swipeAnimatedStyle,
          ]}
          className="w-full flex-row items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-3 shadow-lg"
        >
          <Pressable
            onPress={onDismiss}
            className="flex-1 flex-row items-center gap-2.5 active:opacity-85"
          >
            <IconComponent size={17} color={iconColor} />
            <Text className="flex-1 text-sm text-foreground" numberOfLines={2}>
              {toast.message}
            </Text>
          </Pressable>

          {toast.actionLabel && toast.onAction ? (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                const action = toast.onAction;
                onDismiss();
                action?.();
              }}
              hitSlop={8}
              className="shrink-0 rounded-lg bg-primary/15 px-2.5 py-1.5 active:opacity-75"
            >
              <Text className="text-xs text-brand-text">{toast.actionLabel}</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

export function NotesToast({ toast, onDismiss }: NotesToastProps) {
  const insets = useSafeAreaInsets();

  if (!toast) return null;

  return (
    <Portal name="notes-floating-toast">
      <View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { paddingTop: Math.max(insets.top, 12) + 8 }]}
        className="items-center px-4"
      >
        <ToastBanner key={toast.id} toast={toast} onDismiss={onDismiss} />
      </View>
    </Portal>
  );
}

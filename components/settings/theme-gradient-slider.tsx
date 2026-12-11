import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  PanResponder,
  PanResponderGestureState,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/ui/text';

export type GradientStop = {
  offset: string;
  color: string;
};

export type ThemeGradientSliderProps = {
  id: string;
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  stops: GradientStop[];
  thumbColor: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  onDragChange?: (isDragging: boolean) => void;
};

export function ThemeGradientSlider({
  id,
  label,
  valueLabel,
  value,
  min,
  max,
  stops,
  thumbColor,
  disabled = false,
  onChange,
  onChangeEnd,
  onDragChange,
}: ThemeGradientSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const trackRef = useRef<View>(null);
  const layoutRef = useRef<{ pageX: number; width: number }>({ pageX: 0, width: 0 });
  const isDraggingRef = useRef(false);
  const disabledRef = useRef(disabled);
  const onChangeRef = useRef(onChange);
  const onChangeEndRef = useRef(onChangeEnd);
  const onDragChangeRef = useRef(onDragChange);
  const lastValueRef = useRef(value);

  disabledRef.current = disabled;
  onChangeRef.current = onChange;
  onChangeEndRef.current = onChangeEnd;
  onDragChangeRef.current = onDragChange;
  lastValueRef.current = value;

  const measureTrack = useCallback(() => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) {
        layoutRef.current = { pageX: x, width };
        setTrackWidth(width);
      }
    });
  }, []);

  const updateFromPageX = useCallback(
    (pageX: number): number | null => {
      const { pageX: trackX, width } = layoutRef.current;
      if (width <= 0) return null;
      const fraction = Math.max(0, Math.min(1, (pageX - trackX) / width));
      const next = Math.round(min + fraction * (max - min));
      if (next !== lastValueRef.current) {
        lastValueRef.current = next;
        onChangeRef.current(next);
      }
      return next;
    },
    [min, max]
  );

  const finishDrag = useCallback(() => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    onDragChangeRef.current?.(false);
    onChangeEndRef.current?.(lastValueRef.current);
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt: GestureResponderEvent) => {
        if (disabledRef.current) return;
        isDraggingRef.current = true;
        onDragChangeRef.current?.(true);
        const startPageX = evt.nativeEvent.pageX;

        // Apply immediately using cached layout so fast taps never miss before release.
        if (layoutRef.current.width > 0) {
          updateFromPageX(startPageX);
        }

        if (trackRef.current) {
          trackRef.current.measureInWindow((x, _y, width) => {
            if (width > 0) {
              const shifted =
                Math.abs(x - layoutRef.current.pageX) > 1 ||
                Math.abs(width - layoutRef.current.width) > 1;
              layoutRef.current = { pageX: x, width };
              setTrackWidth(width);
              if (shifted) {
                const updated = updateFromPageX(startPageX);
                if (!isDraggingRef.current && updated !== null) {
                  onChangeEndRef.current?.(updated);
                }
              }
            }
          });
        }
        Haptics.selectionAsync();
      },
      onPanResponderMove: (
        _evt: GestureResponderEvent,
        gestureState: PanResponderGestureState
      ) => {
        if (disabledRef.current) return;
        updateFromPageX(gestureState.moveX);
      },
      onPanResponderRelease: () => {
        finishDrag();
      },
      onPanResponderTerminate: () => {
        finishDrag();
      },
    })
  ).current;

  const clampedValue = Math.max(min, Math.min(max, value));
  const fraction = max > min ? (clampedValue - min) / (max - min) : 0;
  const thumbSize = 22;
  const thumbLeft =
    trackWidth > 0
      ? fraction * Math.max(0, trackWidth - thumbSize)
      : 0;

  return (
    <View className={`gap-1 ${disabled ? 'opacity-45' : ''}`}>
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-medium text-muted-foreground">{label}</Text>
        <Text className="font-mono text-xs font-semibold text-foreground">
          {valueLabel}
        </Text>
      </View>

      <View
        ref={trackRef}
        onLayout={measureTrack}
        {...panResponder.panHandlers}
        className="h-9 justify-center"
      >
        <View className="h-4 w-full overflow-hidden rounded-full border border-border">
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="0%">
                {stops.map((stop) => (
                  <Stop
                    key={`${id}-${stop.offset}`}
                    offset={stop.offset}
                    stopColor={stop.color}
                  />
                ))}
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
        </View>

        {trackWidth > 0 && (
          <View
            pointerEvents="none"
            style={{
              left: thumbLeft,
              width: thumbSize,
              height: thumbSize,
              backgroundColor: thumbColor,
            }}
            className="absolute rounded-full border-2 border-white shadow-md elevation-4"
          />
        )}
      </View>
    </View>
  );
}

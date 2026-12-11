import * as Haptics from 'expo-haptics';
import { AlertTriangle, Check } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  GradientStop,
  ThemeGradientSlider,
} from '@/components/settings/theme-gradient-slider';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import {
  getContrastForegroundHsl,
  hexToHsl,
  hexToRgb,
  HslColor,
  hslToHex,
  normalizeHex,
} from '@/lib/theme-helpers';

const HUE_STOPS: GradientStop[] = [
  { offset: '0%', color: '#ff0000' },
  { offset: '17%', color: '#ffff00' },
  { offset: '33%', color: '#00ff00' },
  { offset: '50%', color: '#00ffff' },
  { offset: '67%', color: '#0000ff' },
  { offset: '83%', color: '#ff00ff' },
  { offset: '100%', color: '#ff0000' },
];

export type ThemeCustomColorPickerProps = {
  hex: string;
  isCustomActive: boolean;
  isDark: boolean;
  onApplyHex: (hex: string) => void;
  onDraftHexChange?: (hex: string) => void;
  onDragChange?: (isDragging: boolean) => void;
};

export function ThemeCustomColorPicker({
  hex,
  isCustomActive,
  isDark,
  onApplyHex,
  onDraftHexChange,
  onDragChange,
}: ThemeCustomColorPickerProps) {
  const [hsl, setHsl] = useState<HslColor>(() => hexToHsl(hex));
  const [hexDraft, setHexDraft] = useState<string>(hex.toUpperCase());
  const hslRef = useRef<HslColor>(hsl);
  hslRef.current = hsl;
  const isEditingHexRef = useRef(false);
  const onDraftHexChangeRef = useRef(onDraftHexChange);
  onDraftHexChangeRef.current = onDraftHexChange;

  // Sync draft sliders & hex input whenever the active external color changes (preset tap or reset).
  useEffect(() => {
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    const nextHsl = hexToHsl(normalized);
    hslRef.current = nextHsl;
    setHsl(nextHsl);
    if (!isEditingHexRef.current) {
      setHexDraft(normalized.toUpperCase());
    }
  }, [hex]);

  const updateDraftHsl = useCallback((updater: (prev: HslColor) => HslColor) => {
    const next = updater(hslRef.current);
    hslRef.current = next;
    const nextHex = hslToHex(next);
    setHsl(next);
    if (!isEditingHexRef.current) {
      setHexDraft(nextHex.toUpperCase());
    }
    onDraftHexChangeRef.current?.(nextHex);
  }, []);

  const handleHueChange = useCallback(
    (h: number) => updateDraftHsl((prev) => ({ ...prev, h })),
    [updateDraftHsl]
  );
  const handleSaturationChange = useCallback(
    (s: number) => updateDraftHsl((prev) => ({ ...prev, s })),
    [updateDraftHsl]
  );
  const handleLightnessChange = useCallback(
    (l: number) => updateDraftHsl((prev) => ({ ...prev, l })),
    [updateDraftHsl]
  );

  const currentHex = useMemo(() => hslToHex(hsl), [hsl]);

  const handleHexDraftChange = (text: string) => {
    const sanitized = text.replace(/[^#0-9a-fA-F]/g, '').slice(0, 7).toUpperCase();
    setHexDraft(sanitized);
    const raw = sanitized.replace(/^#/, '');
    if (raw.length === 6) {
      const normalized = normalizeHex(sanitized);
      if (normalized) {
        setHsl(hexToHsl(normalized));
        onDraftHexChangeRef.current?.(normalized);
      }
    }
  };

  const handleHexBlur = () => {
    isEditingHexRef.current = false;
    const normalized = normalizeHex(hexDraft);
    if (normalized) {
      setHsl(hexToHsl(normalized));
      setHexDraft(normalized.toUpperCase());
      onDraftHexChangeRef.current?.(normalized);
    } else {
      setHexDraft(currentHex.toUpperCase());
    }
  };

  const normalizedActiveHex = normalizeHex(hex) ?? hex.toLowerCase();
  const isAlreadyApplied = isCustomActive && currentHex === normalizedActiveHex;

  const applyButtonFg = useMemo(
    () => hslToHex(getContrastForegroundHsl(hexToRgb(currentHex))),
    [currentHex]
  );

  const handleApply = () => {
    const candidateHex = normalizeHex(hexDraft) ?? currentHex;
    setHsl(hexToHsl(candidateHex));
    setHexDraft(candidateHex.toUpperCase());
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onApplyHex(candidateHex);
  };

  const saturationStops = useMemo<GradientStop[]>(
    () => [
      { offset: '0%', color: hslToHex({ h: hsl.h, s: 0, l: hsl.l }) },
      { offset: '100%', color: hslToHex({ h: hsl.h, s: 100, l: hsl.l }) },
    ],
    [hsl.h, hsl.l]
  );

  const lightnessStops = useMemo<GradientStop[]>(
    () => [
      { offset: '0%', color: hslToHex({ h: hsl.h, s: hsl.s, l: 15 }) },
      { offset: '50%', color: hslToHex({ h: hsl.h, s: hsl.s, l: 50 }) },
      { offset: '100%', color: hslToHex({ h: hsl.h, s: hsl.s, l: 85 }) },
    ],
    [hsl.h, hsl.s]
  );

  const hueThumbColor = useMemo(
    () => hslToHex({ h: hsl.h, s: 100, l: 50 }),
    [hsl.h]
  );

  const isExtremeContrast = (!isDark && hsl.l > 88) || (isDark && hsl.l < 12);

  return (
    <View className="gap-3.5">
      <ThemeGradientSlider
        id="theme-hue-gradient"
        label="Hue"
        valueLabel={`${hsl.h}°`}
        value={hsl.h}
        min={0}
        max={359}
        stops={HUE_STOPS}
        thumbColor={hueThumbColor}
        onChange={handleHueChange}
        onDragChange={onDragChange}
      />

      <ThemeGradientSlider
        id="theme-sat-gradient"
        label="Saturation"
        valueLabel={`${hsl.s}%`}
        value={hsl.s}
        min={0}
        max={100}
        stops={saturationStops}
        thumbColor={currentHex}
        onChange={handleSaturationChange}
        onDragChange={onDragChange}
      />

      <ThemeGradientSlider
        id="theme-light-gradient"
        label="Lightness"
        valueLabel={`${hsl.l}%`}
        value={hsl.l}
        min={15}
        max={85}
        stops={lightnessStops}
        thumbColor={currentHex}
        onChange={handleLightnessChange}
        onDragChange={onDragChange}
      />

      {/* Hex Input + Swatch */}
      <View className="gap-1.5 pt-1">
        <Label nativeID="custom-hex-label" className="text-xs text-muted-foreground">
          Hex Code
        </Label>
        <View className="flex-row items-center gap-2.5">
          <View
            style={{ backgroundColor: currentHex }}
            className="h-10 w-10 shrink-0 rounded-lg border border-border"
          />
          <Input
            aria-labelledby="custom-hex-label"
            value={hexDraft}
            onFocus={() => {
              isEditingHexRef.current = true;
            }}
            onChangeText={handleHexDraftChange}
            onBlur={handleHexBlur}
            onSubmitEditing={handleHexBlur}
            placeholder="#10B981"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            className="flex-1 font-mono text-sm"
          />
        </View>
      </View>

      {isExtremeContrast && (
        <View className="flex-row items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
          <AlertTriangle size={14} color="#f59e0b" />
          <Text className="flex-1 text-xs text-amber-500">
            {isDark
              ? 'Very dark custom colors may blend into cards in dark mode.'
              : 'Very light custom colors may blend into cards in light mode.'}
          </Text>
        </View>
      )}

      {/* Apply Custom Color CTA (previews live draft color + contrast foreground) */}
      <Pressable
        onPress={handleApply}
        disabled={isAlreadyApplied}
        style={{ backgroundColor: currentHex }}
        className={`mt-1 h-10 flex-row items-center justify-center gap-2 rounded-lg border border-border/30 px-4 ${
          isAlreadyApplied ? 'opacity-55' : 'active:opacity-85'
        }`}
      >
        <Check size={15} color={applyButtonFg} strokeWidth={2.5} />
        <Text
          style={{ color: applyButtonFg }}
          className="text-sm font-bold"
        >
          {isAlreadyApplied
            ? `Applied (${currentHex.toUpperCase()})`
            : `Apply Color (${currentHex.toUpperCase()})`}
        </Text>
      </Pressable>
    </View>
  );
}

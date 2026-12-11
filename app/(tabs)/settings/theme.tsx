import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Check,
  Monitor,
  Moon,
  RotateCcw,
  Sliders,
  Sun,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeCustomColorPicker } from '@/components/settings/theme-custom-color-picker';
import {
  GradientStop,
  ThemeGradientSlider,
} from '@/components/settings/theme-gradient-slider';
import { ThemePreviewCard } from '@/components/settings/theme-preview-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import {
  DEFAULT_THEME_PREFERENCES,
  MAX_TINT_INTENSITY,
  MIN_TINT_INTENSITY,
  SURFACE_STYLE_OPTIONS,
  SurfaceStyle,
  THEME_MODE_OPTIONS,
  THEME_PRESETS,
  ThemeMode,
} from '@/constants/themes';
import { useAppTheme } from '@/context/theme-context';
import {
  buildSurfaceTokens,
  getContrastForegroundHsl,
  hexToHsl,
  hexToRgb,
  hslToHex,
  hslTripletToHex,
} from '@/lib/theme-helpers';

const MODE_ICONS: Record<ThemeMode, typeof Monitor> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

function SurfaceMiniPreview({
  style,
  isDark,
  accentHex,
  isMonochrome,
  tintIntensity,
}: {
  style: SurfaceStyle;
  isDark: boolean;
  accentHex: string;
  isMonochrome: boolean;
  tintIntensity: number;
}) {
  const previewDark = style === 'amoled' ? true : isDark;
  const tokens = buildSurfaceTokens(
    previewDark,
    style,
    hexToHsl(accentHex),
    isMonochrome,
    tintIntensity
  );
  const bgColor = hslTripletToHex(tokens.background);
  const cardColor = hslTripletToHex(tokens.card);
  const borderColor = hslTripletToHex(tokens.border);

  return (
    <View
      style={{ backgroundColor: bgColor, borderColor }}
      className="h-9 w-full overflow-hidden rounded-lg border p-1.5"
    >
      <View
        style={{ backgroundColor: cardColor, borderColor }}
        className="flex-1 flex-row items-center justify-between rounded border px-1.5"
      >
        <View className="h-1.5 w-6 rounded-full bg-muted-foreground/40" />
        <View
          style={{ backgroundColor: accentHex }}
          className="h-2.5 w-2.5 rounded-full"
        />
      </View>
    </View>
  );
}

export default function ThemeSettingsScreen() {
  const router = useRouter();
  const {
    preferences,
    isDark,
    isMonochrome,
    accentHex,
    colors,
    setMode,
    setPreset,
    setCustomHex,
    setSurfaceStyle,
    setTintIntensity,
    resetTheme,
  } = useAppTheme();

  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [draftCustomHex, setDraftCustomHex] = useState<string | null>(null);
  const [draftTintIntensity, setDraftTintIntensity] = useState<number | null>(null);

  const effectiveAccentHex = draftCustomHex ?? accentHex;
  const effectiveIsMonochrome = draftCustomHex ? false : isMonochrome;
  const effectiveTintIntensity = draftTintIntensity ?? preferences.tintIntensity;

  const isDefault =
    preferences.mode === DEFAULT_THEME_PREFERENCES.mode &&
    preferences.presetId === DEFAULT_THEME_PREFERENCES.presetId &&
    preferences.surfaceStyle === DEFAULT_THEME_PREFERENCES.surfaceStyle &&
    preferences.tintIntensity === DEFAULT_THEME_PREFERENCES.tintIntensity;

  const hasUnsavedDraft =
    Boolean(draftCustomHex) &&
    draftCustomHex!.toLowerCase() !== accentHex.toLowerCase();

  const tintIntensityStops = useMemo<GradientStop[]>(() => {
    const hsl = hexToHsl(effectiveAccentHex);
    const low = buildSurfaceTokens(
      isDark,
      'tinted',
      hsl,
      effectiveIsMonochrome,
      MIN_TINT_INTENSITY
    );
    const mid = buildSurfaceTokens(isDark, 'tinted', hsl, effectiveIsMonochrome, 55);
    const high = buildSurfaceTokens(
      isDark,
      'tinted',
      hsl,
      effectiveIsMonochrome,
      MAX_TINT_INTENSITY
    );
    return [
      { offset: '0%', color: hslTripletToHex(isDark ? low.card : low.background) },
      { offset: '50%', color: hslTripletToHex(isDark ? mid.card : mid.background) },
      { offset: '100%', color: hslTripletToHex(isDark ? high.card : high.background) },
    ];
  }, [effectiveAccentHex, effectiveIsMonochrome, isDark]);

  const tintThumbColor = useMemo(() => {
    const tokens = buildSurfaceTokens(
      isDark,
      'tinted',
      hexToHsl(effectiveAccentHex),
      effectiveIsMonochrome,
      effectiveTintIntensity
    );
    return hslTripletToHex(isDark ? tokens.card : tokens.background);
  }, [effectiveAccentHex, effectiveIsMonochrome, effectiveTintIntensity, isDark]);

  const handleReset = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setDraftCustomHex(null);
    setDraftTintIntensity(null);
    resetTheme();
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {/* Header */}
      <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
        <View className="flex-1 flex-row items-center gap-3 pr-2">
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityLabel="Back to Settings"
            className="h-9 w-9 items-center justify-center rounded-full bg-secondary active:opacity-75"
          >
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </Pressable>
          <View className="flex-1">
            <Text className="text-xl font-bold text-foreground" numberOfLines={1}>
              Theme & Appearance
            </Text>
            <Text className="text-xs text-muted-foreground">
              Customize mode, surfaces, and colors
            </Text>
          </View>
        </View>

        <Button
          size="sm"
          variant="outline"
          disabled={isDefault}
          onPress={handleReset}
          className="h-8 gap-1.5 px-2.5"
        >
          <RotateCcw size={13} color={colors.mutedForeground} />
          <Text className="text-xs">Reset</Text>
        </Button>
      </View>

      {/* Pinned Live Preview */}
      <View className="gap-2 border-b border-border bg-background px-4 py-3">
        <View className="flex-row items-center justify-between px-1">
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Preview
          </Text>
          {hasUnsavedDraft && (
            <Badge variant="outline" className="px-2 py-0">
              <Text className="text-[10px] font-medium text-muted-foreground">
                Unsaved custom color
              </Text>
            </Badge>
          )}
        </View>
        <ThemePreviewCard
          previewHex={draftCustomHex}
          previewTintIntensity={draftTintIntensity}
        />
      </View>

      <ScrollView
        className="flex-1"
        scrollEnabled={!isDraggingSlider}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 p-4 pb-10"
        showsVerticalScrollIndicator={false}
      >
        {/* Appearance Mode */}
        <View className="gap-2">
          <Text className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Appearance Mode
          </Text>
          <View className="flex-row gap-2">
            {THEME_MODE_OPTIONS.map((option) => {
              const IconComponent = MODE_ICONS[option.value];
              const isSelected = preferences.mode === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setMode(option.value);
                  }}
                  className={`flex-1 items-center gap-1.5 rounded-xl border p-3 active:opacity-80 ${
                    isSelected
                      ? 'border-primary bg-primary/15'
                      : 'border-border bg-card'
                  }`}
                >
                  <IconComponent
                    size={18}
                    color={isSelected ? colors.brandText : colors.mutedForeground}
                  />
                  <Text
                    className={`text-xs font-semibold ${
                      isSelected ? 'text-brand-text' : 'text-foreground'
                    }`}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Surface Style */}
        <View className="gap-2">
          <Text className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Surface Style
          </Text>
          <View className="flex-row gap-2">
            {SURFACE_STYLE_OPTIONS.map((option) => {
              const isSelected = preferences.surfaceStyle === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSurfaceStyle(option.value);
                  }}
                  className={`flex-1 gap-2 rounded-xl border p-2.5 active:opacity-80 ${
                    isSelected
                      ? 'border-primary bg-primary/15'
                      : 'border-border bg-card'
                  }`}
                >
                  <SurfaceMiniPreview
                    style={option.value}
                    isDark={isDark}
                    accentHex={effectiveAccentHex}
                    isMonochrome={effectiveIsMonochrome}
                    tintIntensity={effectiveTintIntensity}
                  />
                  <View className="items-center">
                    <Text
                      className={`text-xs font-semibold ${
                        isSelected ? 'text-brand-text' : 'text-foreground'
                      }`}
                    >
                      {option.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {preferences.surfaceStyle === 'amoled' && !isDark && (
            <Text className="px-1 text-xs text-muted-foreground">
              AMOLED true-black surfaces take effect when Dark mode is active.
            </Text>
          )}
          {preferences.surfaceStyle === 'tinted' && effectiveIsMonochrome && (
            <Text className="px-1 text-xs text-muted-foreground">
              Pick a chromatic color below to tint surfaces with your theme hue.
            </Text>
          )}
          {preferences.surfaceStyle === 'tinted' && !effectiveIsMonochrome && (
            <View className="mt-1 rounded-2xl border border-border bg-card px-4 py-3">
              <ThemeGradientSlider
                id="theme-tint-intensity-gradient"
                label="Tint Intensity"
                valueLabel={`${effectiveTintIntensity}%`}
                value={effectiveTintIntensity}
                min={MIN_TINT_INTENSITY}
                max={MAX_TINT_INTENSITY}
                stops={tintIntensityStops}
                thumbColor={tintThumbColor}
                onChange={setDraftTintIntensity}
                onChangeEnd={(finalValue) => {
                  setDraftTintIntensity(null);
                  setTintIntensity(finalValue);
                }}
                onDragChange={setIsDraggingSlider}
              />
            </View>
          )}
        </View>

        {/* Curated Color Presets (12 colors in a 4x3 grid) */}
        <View className="gap-2">
          <Text className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Theme Color
          </Text>
          <View className="rounded-2xl border border-border bg-card p-3">
            <View className="flex-row flex-wrap">
              {THEME_PRESETS.map((preset) => {
                const isSelected = preferences.presetId === preset.id;
                const swatchHex =
                  isDark && preset.darkHex ? preset.darkHex : preset.hex;
                const checkColor = hslToHex(
                  getContrastForegroundHsl(hexToRgb(swatchHex))
                );

                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setDraftCustomHex(null);
                      setPreset(preset.id);
                    }}
                    className="w-1/4 items-center gap-1.5 py-2.5 active:opacity-75"
                  >
                    <View
                      className={`h-11 w-11 items-center justify-center rounded-full border-2 ${
                        isSelected ? 'border-foreground' : 'border-transparent'
                      }`}
                    >
                      <View
                        style={{ backgroundColor: swatchHex }}
                        className="h-9 w-9 items-center justify-center rounded-full border border-border/40"
                      >
                        {isSelected && (
                          <Check size={16} color={checkColor} strokeWidth={3} />
                        )}
                      </View>
                    </View>
                    <Text
                      className={`text-[11px] ${
                        isSelected
                          ? 'font-bold text-foreground'
                          : 'font-medium text-muted-foreground'
                      }`}
                      numberOfLines={1}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Custom Color Picker */}
        <View className="gap-2">
          <View className="flex-row items-center justify-between px-1">
            <View className="flex-row items-center gap-1.5">
              <Sliders size={13} color={colors.mutedForeground} />
              <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Custom Color
              </Text>
            </View>

            {preferences.presetId === 'custom' && (
              <Badge className="bg-primary/15 px-2 py-0">
                <Text className="text-[10px] font-semibold text-brand-text">
                  Active
                </Text>
              </Badge>
            )}
          </View>

          <View className="rounded-2xl border border-border bg-card p-4">
            <ThemeCustomColorPicker
              hex={accentHex}
              isCustomActive={preferences.presetId === 'custom'}
              isDark={isDark}
              onDraftHexChange={setDraftCustomHex}
              onApplyHex={(nextHex) => {
                setDraftCustomHex(null);
                setCustomHex(nextHex);
              }}
              onDragChange={setIsDraggingSlider}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

import { ShoppingCart, Tag } from 'lucide-react-native';
import { vars } from 'nativewind';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { resolveThemePalette } from '@/lib/theme-helpers';

export type ThemePreviewCardProps = {
  /** Optional unsaved draft hex from the custom color picker to preview locally without re-rendering the whole app. */
  previewHex?: string | null;
  /** Optional live tint intensity while dragging the Tinted intensity slider. */
  previewTintIntensity?: number | null;
};

export function ThemePreviewCard({
  previewHex,
  previewTintIntensity,
}: ThemePreviewCardProps) {
  const { preferences, colorScheme } = useAppTheme();

  const palette = useMemo(() => {
    const effectivePrefs = {
      ...preferences,
      ...(previewHex
        ? { presetId: 'custom' as const, customHex: previewHex }
        : {}),
      ...(previewTintIntensity !== null && previewTintIntensity !== undefined
        ? { tintIntensity: previewTintIntensity }
        : {}),
    };
    return resolveThemePalette(effectivePrefs, colorScheme);
  }, [preferences, previewHex, previewTintIntensity, colorScheme]);

  // Always pass vars() from initial render so NativeWind never remounts this subtree.
  const previewVarsStyle = useMemo(() => vars(palette.cssVars), [palette.cssVars]);

  return (
    <View
      style={previewVarsStyle}
      className="gap-2.5 rounded-2xl border border-border bg-card p-3"
    >
      {/* Top Row: Mini Filter Chips + Switch */}
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-1.5">
          <View className="rounded-full border border-primary bg-primary px-3 py-1">
            <Text className="text-[11px] font-semibold text-primary-foreground">
              All Stores
            </Text>
          </View>
          <View className="rounded-full border border-border bg-secondary px-3 py-1">
            <Text className="text-[11px] font-medium text-secondary-foreground">
              Grocery
            </Text>
          </View>
        </View>

        <Switch checked onCheckedChange={() => {}} pointerEvents="none" />
      </View>

      {/* Middle Row: Mock Product Price Comparison */}
      <View className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-background p-3">
        <View className="flex-1 gap-1">
          <View className="flex-row items-center gap-1.5">
            <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
              Fresh Milk 1L
            </Text>
            <Badge className="bg-primary/15 px-1.5 py-0">
              <Text className="text-[10px] font-semibold text-brand-text">
                Best Price
              </Text>
            </Badge>
          </View>
          <View className="flex-row items-center gap-1">
            <Tag size={11} color={palette.colors.mutedForeground} />
            <Text className="text-xs text-muted-foreground">
              3 stores compared
            </Text>
          </View>
        </View>

        <Text className="font-mono text-lg font-extrabold text-brand-text">
          ₱98.50
        </Text>
      </View>

      {/* Bottom Row: Primary CTA + Outline Button */}
      <View className="flex-row items-center gap-2">
        <Button size="sm" variant="outline" className="flex-1" pointerEvents="none">
          <Text>Details</Text>
        </Button>
        <Button size="sm" className="flex-1" pointerEvents="none">
          <Icon as={ShoppingCart} size={14} />
          <Text>Add to Cart</Text>
        </Button>
      </View>
    </View>
  );
}

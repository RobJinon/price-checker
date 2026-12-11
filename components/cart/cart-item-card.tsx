import * as Haptics from 'expo-haptics';
import {
  CheckSquare,
  Minus,
  Plus,
  Scale,
  ShoppingBag,
  Square,
  Trash2,
} from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import {
  CartItem,
  convertMeasureValue,
  MeasureMode,
  normalizeDbWeightUnit,
  WeightUnit,
} from '@/context/cart-context';
import { useAppTheme } from '@/context/theme-context';
import { Product } from '@/data/mock-products';

const WEIGHT_UNITS: WeightUnit[] = ['kg', 'g', 'L', 'mL'];

export type CartItemPriceInfo = {
  unitPrice: number;
  packCount: number;
  isStoreMatch: boolean;
  isOverridden: boolean;
};

export type CartItemCardProps = {
  item: CartItem;
  product: Product | undefined;
  priceInfo: CartItemPriceInfo;
  hasActiveVendor: boolean;
  isSelectionMode: boolean;
  isChecked: boolean;
  onToggleSelected: (itemId: string) => void;
  onOpenPriceOverride: (item: CartItem) => void;
  onUpdateMeasure: (itemId: string, mode: MeasureMode, unit?: WeightUnit) => void;
  onUpdateQuantity: (itemId: string, quantity: number) => void;
  onRemove: (itemId: string) => void;
};

export function CartItemCard({
  item,
  product,
  priceInfo,
  hasActiveVendor,
  isSelectionMode,
  isChecked,
  onToggleSelected,
  onOpenPriceOverride,
  onUpdateMeasure,
  onUpdateQuantity,
  onRemove,
}: CartItemCardProps) {
  const { colors } = useAppTheme();
  const { unitPrice, packCount, isStoreMatch, isOverridden } = priceInfo;
  const subtotal = unitPrice * item.quantity;
  const step =
    item.mode === 'qty'
      ? Math.max(1, item.packCount ?? 1)
      : item.unit === 'g' || item.unit === 'mL'
        ? 100
        : 0.25;

  const normalizedDbUnit = normalizeDbWeightUnit(product?.unit);
  const convertedDbSize =
    product?.unitSize !== null &&
    product?.unitSize !== undefined &&
    product.unitSize > 0
      ? normalizedDbUnit
        ? convertMeasureValue(Number(product.unitSize), normalizedDbUnit, item.unit)
        : Number(product.unitSize)
      : null;
  const dbSizeLabel =
    convertedDbSize !== null
      ? `${convertedDbSize} ${normalizedDbUnit ? item.unit : product?.unit ?? ''}`.trim()
      : '';

  return (
    <Animated.View
      layout={LinearTransition.springify().damping(18).stiffness(180)}
      exiting={FadeOut.duration(180)}
    >
      <ReanimatedSwipeable
        friction={2}
        rightThreshold={40}
        overshootRight={false}
        enabled={!isSelectionMode}
        renderRightActions={() => (
          <View className="flex-row items-stretch pl-2">
            <Pressable
              onPress={() => {
                Haptics.notificationAsync(
                  Haptics.NotificationFeedbackType.Warning
                );
                onRemove(item.id);
              }}
              accessibilityLabel="Remove item from cart"
              className="w-20 items-center justify-center gap-1 rounded-2xl bg-destructive active:opacity-80"
            >
              <Trash2 size={18} color="#ffffff" />
              <Text className="text-xs font-semibold text-white">
                Remove
              </Text>
            </Pressable>
          </View>
        )}
      >
        <Pressable
          onPress={
            isSelectionMode ? () => onToggleSelected(item.id) : undefined
          }
          className={`gap-3 rounded-2xl border bg-card p-3.5 ${
            isSelectionMode && isChecked
              ? 'border-primary bg-primary/5'
              : 'border-border'
          }`}
        >
          {/* Top Row: Animated Bulk Checkbox + Product Name */}
          <View className="flex-row items-start gap-2.5">
            {isSelectionMode && (
              <Animated.View
                entering={FadeIn.duration(180)}
                exiting={FadeOut.duration(140)}
                className="pt-0.5"
              >
                <Pressable
                  onPress={() => onToggleSelected(item.id)}
                  hitSlop={8}
                >
                  {isChecked ? (
                    <CheckSquare size={20} color={colors.brandText} />
                  ) : (
                    <Square size={20} color={colors.mutedForeground} />
                  )}
                </Pressable>
              </Animated.View>
            )}

            <View className="flex-1">
              <Text className="text-base font-semibold text-foreground">
                {product?.name ?? 'Unknown Product'}
              </Text>

              <Pressable
                onPress={() => onOpenPriceOverride(item)}
                className="mt-1 flex-row flex-wrap items-center gap-1.5"
              >
                {!isStoreMatch && !isOverridden && hasActiveVendor ? (
                  <>
                    <Text className="text-xs font-medium text-amber-500">
                      No price at this store
                    </Text>
                    <Badge variant="secondary" className="px-1.5 py-0">
                      <Text className="text-[10px] text-muted-foreground">
                        Tap to set
                      </Text>
                    </Badge>
                  </>
                ) : (
                  <>
                    <Text className="text-xs font-medium text-brand-text">
                      ₱{unitPrice.toFixed(2)}
                      {item.mode === 'weight' ? ` / ${item.unit}` : ' each'}
                    </Text>

                    {item.mode === 'qty' && (item.packCount ?? 1) > 1 && (
                      <Badge variant="secondary" className="px-1.5 py-0">
                        <Text className="text-[10px] text-muted-foreground">
                          {packCount}x bundle
                        </Text>
                      </Badge>
                    )}

                    {item.mode === 'weight' && Boolean(dbSizeLabel) && (
                      <Badge variant="secondary" className="px-1.5 py-0">
                        <Text className="text-[10px] text-muted-foreground">
                          Pack: {dbSizeLabel}
                        </Text>
                      </Badge>
                    )}

                    {isOverridden && (
                      <Badge variant="outline" className="px-1.5 py-0">
                        <Text className="text-[10px] text-amber-400">
                          Custom price
                        </Text>
                      </Badge>
                    )}
                  </>
                )}
              </Pressable>
            </View>
          </View>

          {/* Mode Switcher: Quantity (pcs) vs Weight / Volume (meat, etc.) */}
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row rounded-lg bg-secondary p-0.5">
              <Pressable
                onPress={() => onUpdateMeasure(item.id, 'qty')}
                className={`flex-row items-center gap-1 rounded-md px-2.5 py-1 ${
                  item.mode === 'qty' ? 'bg-background shadow-xs' : ''
                }`}
              >
                <ShoppingBag
                  size={12}
                  color={item.mode === 'qty' ? colors.brandText : colors.mutedForeground}
                />
                <Text
                  className={`text-xs font-medium ${
                    item.mode === 'qty'
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  Qty
                </Text>
              </Pressable>

              <Pressable
                onPress={() => onUpdateMeasure(item.id, 'weight')}
                className={`flex-row items-center gap-1 rounded-md px-2.5 py-1 ${
                  item.mode === 'weight' ? 'bg-background shadow-xs' : ''
                }`}
              >
                <Scale
                  size={12}
                  color={item.mode === 'weight' ? colors.brandText : colors.mutedForeground}
                />
                <Text
                  className={`text-xs font-medium ${
                    item.mode === 'weight'
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  Weight / Vol
                </Text>
              </Pressable>
            </View>

            {/* Unit Selector when Weight / Volume is active */}
            {item.mode === 'weight' && (
              <View className="flex-row items-center gap-1">
                {WEIGHT_UNITS.map((unitOption) => (
                  <Pressable
                    key={unitOption}
                    onPress={() =>
                      onUpdateMeasure(item.id, 'weight', unitOption)
                    }
                    className={`rounded-md border px-2 py-0.5 ${
                      item.unit === unitOption
                        ? 'border-primary bg-primary/15'
                        : 'border-border bg-background'
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        item.unit === unitOption
                          ? 'text-brand-text'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {unitOption}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {/* Bottom Row: Stepper + Direct Numeric Input + Line Subtotal */}
          <View className="flex-row items-center justify-between border-t border-border/60 pt-2.5">
            <View className="flex-row items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  Haptics.selectionAsync();
                  onUpdateQuantity(item.id, item.quantity - step);
                }}
                className="h-8 w-8 rounded-full p-0"
              >
                <Minus size={14} color="#a1a1aa" />
              </Button>

              <View className="flex-row items-center gap-1">
                <Input
                  keyboardType="decimal-pad"
                  value={String(item.quantity)}
                  onChangeText={(text) => {
                    const cleaned = text.replace(/[^0-9.]/g, '');
                    if (cleaned === '') return;
                    const val = parseFloat(cleaned);
                    if (!Number.isNaN(val)) {
                      onUpdateQuantity(item.id, val);
                    }
                  }}
                  className="h-8 w-16 px-2 text-center font-mono text-xs font-bold"
                />
                <Text className="text-xs font-medium text-muted-foreground">
                  {item.mode === 'qty' ? 'pcs' : item.unit}
                </Text>
              </View>

              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  Haptics.selectionAsync();
                  onUpdateQuantity(item.id, item.quantity + step);
                }}
                className="h-8 w-8 rounded-full p-0"
              >
                <Plus size={14} color="#a1a1aa" />
              </Button>
            </View>

            <View className="items-end">
              <Text className="text-[10px] text-muted-foreground">
                Subtotal
              </Text>
              <Text className="font-mono text-base font-bold text-foreground">
                ₱{subtotal.toFixed(2)}
              </Text>
            </View>
          </View>
        </Pressable>
      </ReanimatedSwipeable>
    </Animated.View>
  );
}

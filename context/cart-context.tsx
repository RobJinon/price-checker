import * as Haptics from 'expo-haptics';
import { Store } from 'lucide-react-native';
import { createContext, useContext, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { VendorAvatar } from '@/components/vendor-avatar';
import { useProducts } from '@/context/products-context';
import { useAppTheme } from '@/context/theme-context';
import { Product } from '@/data/mock-products';

export type MeasureMode = 'qty' | 'weight';
export type WeightUnit = 'kg' | 'g' | 'L' | 'mL';

export type CartItem = {
  id: string;
  productId: string;
  mode: MeasureMode;
  quantity: number; // Integer count for 'qty', decimal amount (e.g. 1.35) for 'weight'
  packCount: number; // 1 for single item, >1 when added as a store bundle (e.g. 5)
  unit: WeightUnit;
  overrideUnitPrice?: number; // Used if product has no recorded price for the selected store
};

type CartContextValue = {
  selectedVendorId: string | null;
  setSelectedVendorId: (vendorId: string | null) => void;
  items: CartItem[];
  addToCart: (
    product: Product,
    options?: { mode?: MeasureMode; quantity?: number; unit?: WeightUnit; packCount?: number }
  ) => void;
  updateItemQuantity: (itemId: string, quantity: number) => void;
  updateItemMeasure: (itemId: string, mode: MeasureMode, unit?: WeightUnit) => void;
  setOverrideUnitPrice: (itemId: string, price: number | undefined) => void;
  removeFromCart: (itemId: string) => void;
  removeManyFromCart: (itemIds: string[]) => void;
  clearCart: () => void;
  getItemUnitPrice: (item: CartItem) => {
    unitPrice: number;
    packCount: number;
    bundlePrice?: number;
    isStoreMatch: boolean;
    isOverridden: boolean;
  };
  totalAmount: number;
  totalItemsCount: number;
};

const WEIGHT_UNIT_FACTORS: Record<WeightUnit, number> = {
  g: 1,
  mL: 1,
  kg: 1000,
  L: 1000,
};

export function convertMeasureValue(
  value: number,
  fromUnit: WeightUnit,
  toUnit: WeightUnit
): number {
  if (fromUnit === toUnit) return value;
  const converted =
    (value * WEIGHT_UNIT_FACTORS[fromUnit]) / WEIGHT_UNIT_FACTORS[toUnit];
  return Math.round(converted * 10000) / 10000;
}

export function convertMeasureUnitPrice(
  unitPrice: number,
  fromUnit: WeightUnit,
  toUnit: WeightUnit
): number {
  if (fromUnit === toUnit) return unitPrice;
  const converted =
    (unitPrice * WEIGHT_UNIT_FACTORS[toUnit]) / WEIGHT_UNIT_FACTORS[fromUnit];
  return Math.round(converted * 1000000) / 1000000;
}

export function normalizeDbWeightUnit(rawUnit?: string | null): WeightUnit | null {
  const normalized = rawUnit?.trim().toLowerCase();
  if (normalized === 'g') return 'g';
  if (normalized === 'kg') return 'kg';
  if (normalized === 'ml') return 'mL';
  if (normalized === 'l') return 'L';
  return null;
}

export function resolveProductWeightDefaults(product?: Product): {
  unit: WeightUnit;
  quantity: number;
} {
  const unit = normalizeDbWeightUnit(product?.unit);
  if (!unit) {
    return { unit: 'kg', quantity: 0.5 };
  }

  const size =
    product?.unitSize !== null && product?.unitSize !== undefined && product.unitSize > 0
      ? Number(product.unitSize)
      : unit === 'g' || unit === 'mL'
        ? 100
        : 1;

  return { unit, quantity: size };
}

type PendingCartOptions = {
  mode?: MeasureMode;
  quantity?: number;
  unit?: WeightUnit;
  packCount?: number;
};

type PendingCartAdd = {
  product: Product;
  options?: PendingCartOptions;
};

type PendingPackSelect = {
  product: Product;
  vendorId: string;
  options?: PendingCartOptions;
  choices: { packCount: number; price: number; unitPrice: number }[];
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const { products, vendors } = useProducts();
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [items, setItems] = useState<CartItem[]>([]);
  const [pendingAdd, setPendingAdd] = useState<PendingCartAdd | null>(null);
  const [pendingPackSelect, setPendingPackSelect] = useState<PendingPackSelect | null>(null);

  const activePrompt = pendingAdd || pendingPackSelect;
  const pendingPackVendor = pendingPackSelect
    ? vendors.find((v) => v.id === pendingPackSelect.vendorId)
    : undefined;

  const closePrompt = (onFinished?: () => void) => {
    setPendingAdd(null);
    setPendingPackSelect(null);
    if (onFinished) {
      onFinished();
    }
  };

  const commitAddToCart = (
    product: Product,
    options?: PendingCartOptions,
    overrideVendorId?: string | null
  ) => {
    const targetVendorId = overrideVendorId ?? selectedVendorId;
    const mode = options?.mode ?? 'qty';
    const weightDefaults = resolveProductWeightDefaults(product);
    const unit = options?.unit ?? weightDefaults.unit;

    // Determine packCount from explicit option or the vendor's price entry
    let resolvedPackCount = options?.packCount;
    if (resolvedPackCount === undefined && targetVendorId) {
      const vendorEntries = product.prices.filter((p) => p.vendorId === targetVendorId);
      if (vendorEntries.length === 1) {
        resolvedPackCount = vendorEntries[0].packCount ?? 1;
      }
    }
    const packCount = Math.max(1, resolvedPackCount ?? 1);

    const defaultQty = mode === 'qty' ? packCount : weightDefaults.quantity;
    const addQty = options?.quantity ?? defaultQty;

    setItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) =>
          item.productId === product.id &&
          item.mode === mode &&
          (item.packCount ?? 1) === packCount
      );

      if (existingIndex >= 0 && mode === 'qty') {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + addQty,
        };
        return updated;
      }

      const newItem: CartItem = {
        id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        productId: product.id,
        mode,
        quantity: addQty,
        packCount,
        unit,
      };
      return [newItem, ...prev];
    });
  };

  const resolveVendorAndAdd = (
    product: Product,
    vendorId: string,
    options?: PendingCartOptions
  ) => {
    if (options?.packCount !== undefined || (options?.mode ?? 'qty') !== 'qty') {
      commitAddToCart(product, options, vendorId);
      return;
    }

    const vendorChoices = product.prices
      .filter((p) => p.vendorId === vendorId)
      .map((p) => {
        const count = p.packCount ?? 1;
        return {
          packCount: count,
          price: p.price,
          unitPrice: p.price / count,
        };
      })
      .sort((a, b) => a.packCount - b.packCount);

    if (vendorChoices.length > 1) {
      setPendingPackSelect({
        product,
        vendorId,
        options,
        choices: vendorChoices,
      });
      return;
    }

    const singlePackCount = vendorChoices[0]?.packCount ?? 1;
    commitAddToCart(product, { ...options, packCount: singlePackCount }, vendorId);
  };

  const addToCart = (product: Product, options?: PendingCartOptions) => {
    if ((items.length === 0 || !selectedVendorId) && vendors.length > 0) {
      setPendingAdd({ product, options });
      return;
    }

    if (selectedVendorId) {
      resolveVendorAndAdd(product, selectedVendorId, options);
    } else {
      commitAddToCart(product, options);
    }
  };

  const handleConfirmVendorForPending = (vendorId: string) => {
    Haptics.selectionAsync();
    const itemToCommit = pendingAdd;
    closePrompt(() => {
      setSelectedVendorId(vendorId);
      if (itemToCommit) {
        resolveVendorAndAdd(itemToCommit.product, vendorId, itemToCommit.options);
      }
    });
  };

  const handleConfirmPackChoice = (packCount: number) => {
    Haptics.selectionAsync();
    const selection = pendingPackSelect;
    closePrompt(() => {
      if (selection) {
        commitAddToCart(
          selection.product,
          { ...selection.options, packCount },
          selection.vendorId
        );
      }
    });
  };

  const updateItemQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(itemId);
      return;
    }
    const cleanQty = Math.round(quantity * 1000) / 1000;
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, quantity: cleanQty } : item
      )
    );
  };

  const updateItemMeasure = (
    itemId: string,
    mode: MeasureMode,
    unit?: WeightUnit
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const product = products.find((p) => p.id === item.productId);
        const weightDefaults = resolveProductWeightDefaults(product);

        const nextUnit =
          unit ?? (item.mode !== mode && mode === 'weight' ? weightDefaults.unit : item.unit);

        let nextQty = item.quantity;
        let nextOverridePrice = item.overrideUnitPrice;

        if (item.mode !== mode) {
          nextQty =
            mode === 'qty'
              ? Math.max(1, item.packCount ?? 1)
              : weightDefaults.quantity;
        } else if (mode === 'weight' && unit && unit !== item.unit) {
          nextQty = convertMeasureValue(item.quantity, item.unit, unit);
          if (typeof item.overrideUnitPrice === 'number') {
            nextOverridePrice = convertMeasureUnitPrice(
              item.overrideUnitPrice,
              item.unit,
              unit
            );
          }
        }

        return {
          ...item,
          mode,
          unit: nextUnit,
          quantity: nextQty,
          overrideUnitPrice: nextOverridePrice,
        };
      })
    );
  };

  const setOverrideUnitPrice = (itemId: string, price: number | undefined) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, overrideUnitPrice: price } : item
      )
    );
  };

  const removeFromCart = (itemId: string) => {
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const removeManyFromCart = (itemIds: string[]) => {
    const idSet = new Set(itemIds);
    setItems((prev) => prev.filter((item) => !idSet.has(item.id)));
  };

  const clearCart = () => {
    setItems([]);
  };

  const normalizeWeightUnitPrice = (
    rawPerItemPrice: number,
    product: Product,
    targetUnit: WeightUnit
  ): number => {
    const baseSize = product.unitSize && product.unitSize > 0 ? Number(product.unitSize) : 1;
    const rawProductUnit = product.unit?.trim().toLowerCase();
    const perBaseUnit = rawPerItemPrice / baseSize;

    if (rawProductUnit === 'kg' && targetUnit === 'g') return perBaseUnit / 1000;
    if (rawProductUnit === 'g' && targetUnit === 'kg') return perBaseUnit * 1000;
    if (rawProductUnit === 'l' && targetUnit === 'mL') return perBaseUnit / 1000;
    if (rawProductUnit === 'ml' && targetUnit === 'L') return perBaseUnit * 1000;

    return perBaseUnit;
  };

  const getItemUnitPrice = (item: CartItem) => {
    const itemPackCount = item.packCount ?? 1;

    if (typeof item.overrideUnitPrice === 'number' && !Number.isNaN(item.overrideUnitPrice)) {
      return {
        unitPrice: item.overrideUnitPrice,
        packCount: itemPackCount,
        isStoreMatch: false,
        isOverridden: true,
      };
    }

    const product = products.find((p) => p.id === item.productId);
    if (!product || product.prices.length === 0) {
      return { unitPrice: 0, packCount: itemPackCount, isStoreMatch: false, isOverridden: false };
    }

    if (selectedVendorId) {
      const vendorPrices = product.prices.filter((p) => p.vendorId === selectedVendorId);
      const exactPackEntry = vendorPrices.find(
        (p) => (p.packCount ?? 1) === itemPackCount
      );

      const matchedEntry =
        exactPackEntry ??
        [...vendorPrices].sort(
          (a, b) => a.price / (a.packCount ?? 1) - b.price / (b.packCount ?? 1)
        )[0];

      if (matchedEntry) {
        const count = matchedEntry.packCount ?? 1;
        const perPiecePrice = matchedEntry.price / count;
        const resolvedUnitPrice =
          item.mode === 'weight'
            ? normalizeWeightUnitPrice(perPiecePrice, product, item.unit)
            : perPiecePrice;

        return {
          unitPrice: resolvedUnitPrice,
          packCount: count,
          bundlePrice: matchedEntry.price,
          isStoreMatch: true,
          isOverridden: false,
        };
      }
    }

    return {
      unitPrice: 0,
      packCount: itemPackCount,
      isStoreMatch: false,
      isOverridden: false,
    };
  };

  const totalAmount = useMemo(() => {
    return items.reduce((sum, item) => {
      const { unitPrice } = getItemUnitPrice(item);
      return sum + unitPrice * item.quantity;
    }, 0);
  }, [items, products, selectedVendorId]);

  const totalItemsCount = useMemo(() => {
    return items.reduce(
      (count, item) => count + (item.mode === 'qty' ? item.quantity : 1),
      0
    );
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        selectedVendorId,
        setSelectedVendorId,
        items,
        addToCart,
        updateItemQuantity,
        updateItemMeasure,
        setOverrideUnitPrice,
        removeFromCart,
        removeManyFromCart,
        clearCart,
        getItemUnitPrice,
        totalAmount,
        totalItemsCount,
      }}
    >
      {children}

      {/* Store Selection or Pack-Size Choice Dialog */}
      {Boolean(activePrompt) && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) closePrompt();
          }}
        >
          <DialogContent className="max-h-[75vh] w-[92vw] max-w-md">
            {pendingPackSelect ? (
              <>
                <DialogHeader>
                  <View className="flex-row items-center gap-2.5 pr-6">
                    {pendingPackVendor ? (
                      <VendorAvatar
                        name={pendingPackVendor.name}
                        logoUrl={pendingPackVendor.logoUrl}
                        size="sm"
                      />
                    ) : (
                      <View className="h-8 w-8 items-center justify-center rounded-full bg-primary/15">
                        <Store size={16} color={colors.brandText} />
                      </View>
                    )}
                    <DialogTitle>Choose Pack Option</DialogTitle>
                  </View>
                  <DialogDescription numberOfLines={2}>
                    {pendingPackVendor ? pendingPackVendor.name : 'This store'} sells{' '}
                    <Text className="text-xs font-semibold text-foreground">
                      {pendingPackSelect.product.name}
                    </Text>{' '}
                    in multiple pack sizes:
                  </DialogDescription>
                </DialogHeader>

                <ScrollView className="max-h-96" showsVerticalScrollIndicator={false}>
                  <View className="gap-2">
                    {pendingPackSelect.choices.map((choice) => (
                      <Pressable
                        key={choice.packCount}
                        onPress={() => handleConfirmPackChoice(choice.packCount)}
                        className="flex-row items-center justify-between rounded-xl border border-border bg-card px-4 py-3 active:border-primary active:bg-primary/10"
                      >
                        <View className="flex-1 pr-3">
                          <Text className="text-sm font-semibold text-foreground">
                            {choice.packCount === 1
                              ? 'Single Item (1 pc)'
                              : `Bundle of ${choice.packCount} (${choice.packCount} pcs)`}
                          </Text>
                          <Text className="text-xs text-muted-foreground">
                            {choice.packCount > 1
                              ? `₱${choice.unitPrice.toFixed(2)} per piece`
                              : 'Sold individually'}
                          </Text>
                        </View>

                        <Badge className="bg-primary/15">
                          <Text className="text-xs font-bold text-brand-text">
                            ₱{choice.price.toFixed(2)}
                          </Text>
                        </Badge>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              </>
            ) : (
              <>
                <DialogHeader>
                  <View className="flex-row items-center gap-2 pr-6">
                    <View className="h-8 w-8 items-center justify-center rounded-full bg-primary/15">
                      <Store size={16} color={colors.brandText} />
                    </View>
                    <DialogTitle>Where are you buying from?</DialogTitle>
                  </View>
                  <DialogDescription numberOfLines={2}>
                    Choose a store to start your cart with{' '}
                    <Text className="text-xs font-semibold text-foreground">
                      {pendingAdd?.product.name}
                    </Text>
                    .
                  </DialogDescription>
                </DialogHeader>

                <ScrollView className="max-h-96" showsVerticalScrollIndicator={false}>
                  <View className="gap-2">
                    {vendors.map((vendor) => {
                      const matchingPrices = (pendingAdd?.product.prices ?? [])
                        .filter((p) => p.vendorId === vendor.id)
                        .map((p) => {
                          const packCount = p.packCount ?? 1;
                          return { ...p, packCount, unitPrice: p.price / packCount };
                        })
                        .sort((a, b) => a.unitPrice - b.unitPrice);
                      const bestPrice = matchingPrices[0];

                      return (
                        <Pressable
                          key={vendor.id}
                          onPress={() => handleConfirmVendorForPending(vendor.id)}
                          className="flex-row items-center justify-between rounded-xl border border-border bg-card px-3 py-2.5 active:border-primary active:bg-primary/10"
                        >
                          <View className="flex-1 flex-row items-center gap-3 pr-3">
                            <VendorAvatar
                              name={vendor.name}
                              logoUrl={vendor.logoUrl}
                              size="md"
                            />
                            <View className="flex-1">
                              <Text
                                numberOfLines={1}
                                className="text-sm font-semibold text-foreground"
                              >
                                {vendor.name}
                              </Text>
                              {Boolean(vendor.location) && (
                                <Text
                                  className="text-xs text-muted-foreground"
                                  numberOfLines={1}
                                >
                                  {vendor.location}
                                </Text>
                              )}
                            </View>
                          </View>

                          {bestPrice ? (
                            <Badge className="shrink-0 bg-primary/15">
                              <Text className="text-xs font-bold text-brand-text">
                                {matchingPrices.length > 1
                                  ? `${matchingPrices.length} pack options`
                                  : `₱${bestPrice.price.toFixed(2)}${bestPrice.packCount > 1 ? ` (${bestPrice.packCount}x)` : ''}`}
                              </Text>
                            </Badge>
                          ) : (
                            <Text className="shrink-0 text-xs text-muted-foreground">
                              No price
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
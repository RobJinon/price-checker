import * as Haptics from 'expo-haptics';
import { Store } from 'lucide-react-native';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { useProducts } from '@/context/products-context';
import { Product } from '@/data/mock-products';

export type MeasureMode = 'qty' | 'weight';
export type WeightUnit = 'kg' | 'g' | 'L' | 'mL';

export type CartItem = {
  id: string;
  productId: string;
  mode: MeasureMode;
  quantity: number; // Integer count for 'qty', decimal amount (e.g. 1.35) for 'weight'
  unit: WeightUnit;
  overrideUnitPrice?: number; // Used if product has no recorded price for the selected store
};

type CartContextValue = {
  selectedVendorId: string | null;
  setSelectedVendorId: (vendorId: string | null) => void;
  items: CartItem[];
  addToCart: (
    product: Product,
    options?: { mode?: MeasureMode; quantity?: number; unit?: WeightUnit }
  ) => void;
  updateItemQuantity: (itemId: string, quantity: number) => void;
  updateItemMeasure: (itemId: string, mode: MeasureMode, unit?: WeightUnit) => void;
  setOverrideUnitPrice: (itemId: string, price: number | undefined) => void;
  removeFromCart: (itemId: string) => void;
  clearCart: () => void;
  getItemUnitPrice: (item: CartItem) => {
    unitPrice: number;
    packCount?: number;
    isStoreMatch: boolean;
    isOverridden: boolean;
  };
  totalAmount: number;
  totalItemsCount: number;
};

type PendingCartAdd = {
  product: Product;
  options?: { mode?: MeasureMode; quantity?: number; unit?: WeightUnit };
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { products, vendors } = useProducts();
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [items, setItems] = useState<CartItem[]>([]);
  const [pendingAdd, setPendingAdd] = useState<PendingCartAdd | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  const backdropOpacity = useSharedValue(0);
  const sheetTranslateY = useSharedValue(360);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.value }],
  }));

  useEffect(() => {
    if (pendingAdd) {
      backdropOpacity.value = 0;
      sheetTranslateY.value = 360;
      setModalVisible(true);
    }
  }, [pendingAdd, backdropOpacity, sheetTranslateY]);

  const handleModalShow = () => {
    backdropOpacity.value = withTiming(1, { duration: 200 });
    sheetTranslateY.value = withTiming(0, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
  };

  const closePrompt = (onFinished?: () => void) => {
    backdropOpacity.value = withTiming(0, { duration: 170 });
    sheetTranslateY.value = withTiming(
      360,
      { duration: 200, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) {
          runOnJS(setModalVisible)(false);
          runOnJS(setPendingAdd)(null);
          if (onFinished) {
            runOnJS(onFinished)();
          }
        }
      }
    );
  };

  const commitAddToCart = (
    product: Product,
    options?: { mode?: MeasureMode; quantity?: number; unit?: WeightUnit }
  ) => {
    const mode = options?.mode ?? 'qty';
    const unit = options?.unit ?? 'kg';
    const defaultQty = mode === 'qty' ? 1 : 0.5;
    const addQty = options?.quantity ?? defaultQty;

    setItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.productId === product.id && item.mode === mode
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
        unit,
      };
      return [newItem, ...prev];
    });
  };

  const addToCart = (
    product: Product,
    options?: { mode?: MeasureMode; quantity?: number; unit?: WeightUnit }
  ) => {
    if ((items.length === 0 || !selectedVendorId) && vendors.length > 0) {
      setPendingAdd({ product, options });
      return;
    }

    commitAddToCart(product, options);
  };

  const handleConfirmVendorForPending = (vendorId: string) => {
    Haptics.selectionAsync();
    const itemToCommit = pendingAdd;
    closePrompt(() => {
      setSelectedVendorId(vendorId);
      if (itemToCommit) {
        commitAddToCart(itemToCommit.product, itemToCommit.options);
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
        const nextUnit = unit ?? item.unit;
        const nextQty =
          item.mode === mode
            ? item.quantity
            : mode === 'qty'
              ? Math.max(1, Math.round(item.quantity))
              : item.quantity >= 1
                ? item.quantity
                : 0.5;

        return {
          ...item,
          mode,
          unit: nextUnit,
          quantity: nextQty,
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

  const clearCart = () => {
    setItems([]);
  };

  const getItemUnitPrice = (item: CartItem) => {
    if (typeof item.overrideUnitPrice === 'number' && !Number.isNaN(item.overrideUnitPrice)) {
      return {
        unitPrice: item.overrideUnitPrice,
        isStoreMatch: false,
        isOverridden: true,
      };
    }

    const product = products.find((p) => p.id === item.productId);
    if (!product || product.prices.length === 0) {
      return { unitPrice: 0, isStoreMatch: false, isOverridden: false };
    }

    if (selectedVendorId) {
      const storePrices = product.prices
        .filter((p) => p.vendorId === selectedVendorId)
        .map((p) => {
          const packCount = p.packCount ?? 1;
          return {
            unitPrice: p.price / packCount,
            packCount,
          };
        })
        .sort((a, b) => a.unitPrice - b.unitPrice);

      const bestStorePrice = storePrices[0];
      if (bestStorePrice) {
        return {
          unitPrice: bestStorePrice.unitPrice,
          isStoreMatch: true,
          isOverridden: false,
        };
      }
    }

    return {
      unitPrice: 0,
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
        clearCart,
        getItemUnitPrice,
        totalAmount,
        totalItemsCount,
      }}
    >
      {children}

      {/* Store Selection Prompt when Cart is Empty */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="none"
        statusBarTranslucent
        onShow={handleModalShow}
        onRequestClose={() => closePrompt()}
      >
        <View className="flex-1 justify-end">
          <Animated.View
            style={backdropAnimatedStyle}
            className="absolute inset-0 bg-black/60"
          >
            <Pressable className="flex-1" onPress={() => closePrompt()} />
          </Animated.View>

          <Animated.View
            style={sheetAnimatedStyle}
            className="max-h-[75%] rounded-t-3xl border-t border-border bg-background p-5"
          >
            <View className="mb-1 flex-row items-center gap-2">
              <View className="h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15">
                <Store size={16} color="#10b981" />
              </View>
              <Text className="text-lg font-bold text-foreground">
                Where are you buying from?
              </Text>
            </View>
            <Text className="mb-3 text-xs text-muted-foreground" numberOfLines={2}>
              Choose a store to start your cart with{' '}
              <Text className="font-semibold text-xs text-foreground">
                {pendingAdd?.product.name}
              </Text>
              .
            </Text>

            <ScrollView className="gap-2">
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
                    className="mb-2 flex-row items-center justify-between rounded-xl border border-border bg-card px-4 py-3 active:border-emerald-500 active:bg-emerald-500/10"
                  >
                    <View className="flex-1 pr-3">
                      <Text className="text-sm font-semibold text-foreground">
                        {vendor.name}
                      </Text>
                      {Boolean(vendor.location) && (
                        <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                          {vendor.location}
                        </Text>
                      )}
                    </View>

                    {bestPrice ? (
                      <Badge className="bg-emerald-500/15">
                        <Text className="text-xs font-bold text-emerald-500">
                          ₱{bestPrice.unitPrice.toFixed(2)}
                          {bestPrice.packCount > 1 ? '/pc' : ''}
                        </Text>
                      </Badge>
                    ) : (
                      <Text className="text-xs text-muted-foreground">No price</Text>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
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
import * as Haptics from 'expo-haptics';
import { ShoppingCart } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActiveStoreBanner } from '@/components/cart/active-store-banner';
import { CartHeader } from '@/components/cart/cart-header';
import { CartItemCard } from '@/components/cart/cart-item-card';
import { CartTotalFooter } from '@/components/cart/cart-total-footer';
import { PriceOverrideDialog } from '@/components/cart/price-override-dialog';
import { StorePickerDialog } from '@/components/cart/store-picker-dialog';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { CartItem, useCart } from '@/context/cart-context';
import { useProducts } from '@/context/products-context';

export default function CartScreen() {
  const { showConfirm } = useAlertDialog();
  const { products, vendors, getVendorById } = useProducts();
  const {
    selectedVendorId,
    setSelectedVendorId,
    items,
    updateItemQuantity,
    updateItemMeasure,
    setOverrideUnitPrice,
    removeFromCart,
    removeManyFromCart,
    clearCart,
    getItemUnitPrice,
    totalAmount,
    totalItemsCount,
  } = useCart();

  const [storePickerOpen, setStorePickerOpen] = useState(false);
  const [editingPriceState, setEditingPriceState] = useState<{
    item: CartItem;
    initialPrice: number;
  } | null>(null);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  useEffect(() => {
    if (items.length === 0) {
      setIsSelectionMode(false);
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds((prev) =>
        prev.filter((id) => items.some((item) => item.id === id))
      );
    }
  }, [items]);

  const toggleSelectionMode = () => {
    Haptics.selectionAsync();
    setIsSelectionMode((prev) => {
      if (prev) setSelectedItemIds([]);
      return !prev;
    });
  };

  const toggleItemSelected = (itemId: string) => {
    Haptics.selectionAsync();
    setSelectedItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const toggleSelectAll = () => {
    Haptics.selectionAsync();
    if (selectedItemIds.length === items.length) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(items.map((item) => item.id));
    }
  };

  const handleBulkRemove = () => {
    if (selectedItemIds.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    removeManyFromCart(selectedItemIds);
    setSelectedItemIds([]);
    setIsSelectionMode(false);
  };

  const activeVendor = selectedVendorId
    ? getVendorById(selectedVendorId)
    : undefined;

  const handleConfirmClear = () => {
    showConfirm({
      title: 'Clear Cart',
      description: 'Remove all items from your shopping cart?',
      confirmLabel: 'Clear',
      destructive: true,
      onConfirm: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        clearCart();
      },
    });
  };

  const openPriceOverride = (item: CartItem) => {
    const { unitPrice } = getItemUnitPrice(item);
    setEditingPriceState({ item, initialPrice: unitPrice });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <CartHeader
        itemsCount={items.length}
        selectedCount={selectedItemIds.length}
        isSelectionMode={isSelectionMode}
        onToggleSelectionMode={toggleSelectionMode}
        onToggleSelectAll={toggleSelectAll}
        onBulkRemove={handleBulkRemove}
        onConfirmClear={handleConfirmClear}
      />

      <ActiveStoreBanner
        activeVendor={activeVendor}
        onPressChange={() => setStorePickerOpen(true)}
      />

      {/* Cart Items List */}
      {items.length === 0 ? (
        <View className="flex-1 items-center justify-center gap-3 px-8">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-secondary">
            <ShoppingCart size={26} color="#71717a" />
          </View>
          <Text className="text-center text-base font-semibold text-foreground">
            Your cart is empty
          </Text>
          <Text className="text-center text-xs leading-5 text-muted-foreground">
            Scan a product barcode on the Scanner tab and tap Add to Cart to start
            tallying your groceries.
          </Text>
        </View>
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-3 p-4 pb-6"
          showsVerticalScrollIndicator={false}
        >
          {items.map((item) => (
            <CartItemCard
              key={item.id}
              item={item}
              product={products.find((p) => p.id === item.productId)}
              priceInfo={getItemUnitPrice(item)}
              hasActiveVendor={Boolean(activeVendor)}
              isSelectionMode={isSelectionMode}
              isChecked={selectedItemIds.includes(item.id)}
              onToggleSelected={toggleItemSelected}
              onOpenPriceOverride={openPriceOverride}
              onUpdateMeasure={updateItemMeasure}
              onUpdateQuantity={updateItemQuantity}
              onRemove={removeFromCart}
            />
          ))}
        </ScrollView>
      )}

      {items.length > 0 && (
        <CartTotalFooter
          totalAmount={totalAmount}
          totalItemsCount={totalItemsCount}
          activeVendor={activeVendor}
        />
      )}

      <StorePickerDialog
        open={storePickerOpen}
        vendors={vendors}
        selectedVendorId={selectedVendorId}
        onOpenChange={setStorePickerOpen}
        onSelectVendor={setSelectedVendorId}
      />

      <PriceOverrideDialog
        item={editingPriceState?.item ?? null}
        initialPrice={editingPriceState?.initialPrice ?? 0}
        onClose={() => setEditingPriceState(null)}
        onSave={setOverrideUnitPrice}
      />
    </SafeAreaView>
  );
}

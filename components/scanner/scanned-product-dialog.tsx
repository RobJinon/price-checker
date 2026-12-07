import * as Haptics from 'expo-haptics';
import { Lock, Plus, ShoppingCart } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, Keyboard, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AddProductForm } from '@/components/scanner/add-product-form';
import { AddVendorPriceForm } from '@/components/scanner/add-vendor-price-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/auth-context';
import { useCart } from '@/context/cart-context';
import { useProducts } from '@/context/products-context';
import { Product } from '@/data/mock-products';
import { VendorCategory } from '@/data/mock-vendors';
import { useProductLookup } from '@/hooks/use-product-lookup';

function formatUpdatedDate(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(`${dateString.split('T')[0]}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export type ScannedDetails = {
  result: {
    data: string;
    type: string;
  };
  product: Product | null;
  scannedAt: string;
};

type ScannedProductDialogProps = {
  scannedDetails: ScannedDetails | null;
  onClose: () => void;
  onProductCreated: (product: Product) => void;
};

export function ScannedProductDialog({
  scannedDetails,
  onClose,
  onProductCreated,
}: ScannedProductDialogProps) {
  const { isAuthenticated, canEdit, requireAuth } = useAuth();
  const { products, getVendorById, addProduct, upsertVendorPrice } = useProducts();
  const { addToCart, selectedVendorId } = useCart();
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [isAddingPrice, setIsAddingPrice] = useState(false);
  const keyboardOffset = useSharedValue(0);
  const { lookupBarcode } = useProductLookup();
  const [offImageUrl, setOffImageUrl] = useState<string | null>(null);

  const animatedDialogStyle = useAnimatedStyle(() => ({
    marginBottom: keyboardOffset.value,
  }));

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      keyboardOffset.value = withTiming(e.endCoordinates.height, { duration: 250 });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardOffset.value = withTiming(0, { duration: 200 });
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [keyboardOffset]);

  useEffect(() => {
    setIsAddingProduct(false);
    setIsAddingPrice(false);
    keyboardOffset.value = 0;
  }, [scannedDetails?.result.data, keyboardOffset]);

  const liveProduct = scannedDetails?.product
    ? (products.find((p) => p.id === scannedDetails.product?.id) ?? scannedDetails.product)
    : null;

  useEffect(() => {
    const barcode = scannedDetails?.result.data;
    setOffImageUrl(null);
    if (!barcode) return;

    let isMounted = true;
    lookupBarcode(barcode).then((offProduct) => {
      if (isMounted) {
        setOffImageUrl(offProduct?.imageUrl ?? null);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [scannedDetails?.result.data, lookupBarcode]);

  if (!scannedDetails) return null;

  const handleSaveNewProduct = async (data: {
    name: string;
    unitSize?: number | null;
    unit?: string | null;
    vendorName: string;
    vendorCategory?: VendorCategory;
    vendorLocation?: string;
    price: number;
    packCount?: number;
    details: string;
  }) => {
    const created = await addProduct({
      barcode: scannedDetails.result.data,
      ...data,
    });
    setIsAddingProduct(false);
    onProductCreated(created);
  };

  const handleSaveVendorPrice = async (data: {
    vendorName: string;
    vendorCategory?: VendorCategory;
    vendorLocation?: string;
    price: number;
    packCount?: number;
  }) => {
    if (!liveProduct) return;
    await upsertVendorPrice(
      liveProduct.id,
      {
        name: data.vendorName,
        category: data.vendorCategory,
        location: data.vendorLocation,
      },
      data.price,
      data.packCount
    );
    setIsAddingPrice(false);
  };

  const pricesByUnitPrice = liveProduct
    ? [...liveProduct.prices]
        .map((entry) => {
          const packCount = entry.packCount ?? 1;
          return {
            ...entry,
            packCount,
            unitPrice: entry.price / packCount,
            vendor: getVendorById(entry.vendorId),
          };
        })
        .sort((a, b) => a.unitPrice - b.unitPrice)
    : [];

  const lowestEntry = pricesByUnitPrice[0];
  const sortedPrices = selectedVendorId
    ? [...pricesByUnitPrice].sort((a, b) => {
        const aSelected = a.vendorId === selectedVendorId ? 0 : 1;
        const bSelected = b.vendorId === selectedVendorId ? 0 : 1;
        return aSelected - bSelected;
      })
    : pricesByUnitPrice;
  const currentVendorEntry = selectedVendorId
    ? sortedPrices.find((entry) => entry.vendorId === selectedVendorId)
    : undefined;
  const headerEntry = currentVendorEntry ?? lowestEntry;
  const uniqueStoreCount = new Set(sortedPrices.map((entry) => entry.vendorId)).size;

  const sizeLabel = liveProduct
    ? [liveProduct.unitSize, liveProduct.unit]
        .filter((value) => value !== null && value !== undefined && value !== '')
        .join(' ')
    : '';

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-full w-[92vw] max-w-md border-0 bg-transparent p-0 shadow-none">
        <Animated.View
          style={animatedDialogStyle}
          className="max-h-[85vh] gap-4 rounded-lg border border-border bg-background p-6 shadow-lg"
        >
          {liveProduct && isAddingPrice ? (
            <AddVendorPriceForm
              productName={liveProduct.name}
              existingPrices={liveProduct.prices}
              onSave={handleSaveVendorPrice}
              onCancel={() => setIsAddingPrice(false)}
            />
          ) : liveProduct ? (
            <>
              <DialogHeader>
                <View className="flex-col items-center gap-3">
                  {offImageUrl && (
                    <View className="h-24 w-24 overflow-hidden rounded-2xl border border-border bg-white p-2">
                      <Image
                        source={{ uri: offImageUrl }}
                        className="h-full w-full"
                        resizeMode="contain"
                        onError={() => setOffImageUrl(null)}
                      />
                    </View>
                  )}

                  <View className="w-full items-center gap-2">
                    <DialogTitle className="text-center leading-snug">
                      {liveProduct.name}
                    </DialogTitle>

                    {Boolean(sizeLabel) && (
                      <Badge variant="outline">
                        <Text className="text-xs font-medium text-muted-foreground">
                          {sizeLabel}
                        </Text>
                      </Badge>
                    )}

                    {headerEntry && (
                      <View className="flex-row flex-wrap items-center justify-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1">
                        <Text className="text-xl font-extrabold text-emerald-500">
                          ₱{headerEntry.price.toFixed(2)}
                        </Text>
                        <Text className="text-xs text-muted-foreground">
                          at{' '}
                          <Text className='text-xs font-semibold'>
                            {headerEntry.vendor?.name ?? 'Unknown Store'}
                          </Text>
                          {headerEntry.packCount > 1
                            ? ` (${headerEntry.packCount}x • ₱${headerEntry.unitPrice.toFixed(2)}/pc)`
                            : ''}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </DialogHeader>

              <ScrollView
                className="my-4 max-h-full flex-shrink"
                nestedScrollEnabled
                showsVerticalScrollIndicator
              >
                <View className="gap-3 pr-1" onStartShouldSetResponder={() => true}>
                  <View className="gap-1.5">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-xs font-semibold uppercase text-muted-foreground">
                        Prices by Store ( {uniqueStoreCount}{' '}
                        {uniqueStoreCount === 1 ? 'store' : 'stores'} )
                      </Text>
                      <Pressable
                        onPress={() =>
                          requireAuth(() => setIsAddingPrice(true), 'add or update store prices')
                        }
                        className="flex-row items-center gap-1 rounded-full bg-secondary px-2.5 py-1 active:opacity-75"
                      >
                        {canEdit ? (
                          <Plus size={13} color="#10b981" />
                        ) : (
                          <Lock size={12} color="#71717a" />
                        )}
                        <Text
                          className={
                            canEdit
                              ? 'text-xs font-semibold text-emerald-500'
                              : 'text-xs font-semibold text-muted-foreground'
                          }
                        >
                          Add Price
                        </Text>
                      </Pressable>
                    </View>

                    {sortedPrices.length === 0 ? (
                      <Text className="py-2 text-xs text-muted-foreground">
                        {canEdit
                          ? 'No store prices recorded yet. Tap "Add Price" to add one.'
                          : isAuthenticated
                            ? 'No store prices recorded yet. Approval is required to add prices.'
                            : 'No store prices recorded yet. Sign in to add one.'}
                      </Text>
                    ) : (
                      <View className="my-2 gap-2">
                        {sortedPrices.map((entry, index) => {
                          const isBest =
                            lowestEntry !== undefined &&
                            entry.unitPrice === lowestEntry.unitPrice;
                          const isCurrentStore = Boolean(
                            selectedVendorId && entry.vendorId === selectedVendorId
                          );
                          return (
                            <View
                              key={`${entry.vendorId}-${entry.packCount}-${index}`}
                              className={`flex-row items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                                isBest
                                  ? 'border-emerald-500/30 bg-emerald-500/10'
                                  : 'border-border/60 bg-secondary/50'
                              }`}
                            >
                              <View className="flex-1 gap-0.5 pr-3">
                                <View className="flex-row flex-wrap items-center gap-1.5">
                                  <Text className="text-sm font-semibold text-foreground">
                                    {entry.vendor?.name ?? 'Unknown Store'}
                                  </Text>
                                  {isCurrentStore && (
                                    <View className="rounded-full bg-secondary px-2 py-0">
                                      <Text className="text-[10px] font-semibold text-muted-foreground">
                                        Current
                                      </Text>
                                    </View>
                                  )}
                                  {isBest && (
                                    <View className="rounded-full bg-emerald-500/20 px-2 py-0">
                                      <Text className="text-[10px] font-bold text-emerald-500">
                                        Best
                                      </Text>
                                    </View>
                                  )}
                                </View>

                                {Boolean(entry.vendor?.location) && (
                                  <Text
                                    className="text-xs text-muted-foreground/50"
                                    numberOfLines={1}
                                  >
                                    {entry.vendor?.location}
                                  </Text>
                                )}

                                {entry.packCount > 1 && (
                                  <Text className="text-[11px] font-medium text-muted-foreground">
                                    Bundle of {entry.packCount}
                                  </Text>
                                )}

                                <Text className="text-[11px] text-muted-foreground/50">
                                  Updated {formatUpdatedDate(entry.updatedAt)}
                                </Text>
                              </View>

                              <View className="shrink-0 items-end">
                                <Text
                                  className={`font-mono text-base font-extrabold ${
                                    isBest ? 'text-emerald-500' : 'text-foreground'
                                  }`}
                                >
                                  ₱{entry.price.toFixed(2)}
                                </Text>
                                {entry.packCount > 1 && (
                                  <Text className="text-[11px] font-medium text-muted-foreground">
                                    ₱{entry.unitPrice.toFixed(2)}/pc
                                  </Text>
                                )}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </View>

                  <Separator />

                  <View className="gap-1">
                    <Text className="text-xs font-semibold uppercase text-muted-foreground">
                      Product Details
                    </Text>
                    <Text className="text-sm leading-relaxed text-foreground">
                      {liveProduct.details}
                    </Text>
                  </View>

                  <Separator />

                  <View className="gap-1">
                    <Text className="text-xs font-semibold uppercase text-muted-foreground">
                      Barcode
                    </Text>
                    <View className="w-full flex-row justify-between">
                      <Text className="font-mono text-sm text-foreground" selectable>
                        {scannedDetails.result.data}
                      </Text>
                      <Badge variant="secondary">
                        <Text>{scannedDetails.result.type.toUpperCase()}</Text>
                      </Badge>
                    </View>
                  </View>
                </View>
              </ScrollView>

              <DialogFooter className="mt-4 flex-row gap-3">
                <Button variant="outline" className="flex-1" onPress={onClose}>
                  <Text>Scan Again</Text>
                </Button>
                <Button
                  className="flex-1 flex-row items-center justify-center gap-2 bg-emerald-500 active:bg-emerald-600"
                  onPress={() => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    addToCart(liveProduct);
                    onClose();
                  }}
                >
                  <ShoppingCart size={16} color="#000" />
                  <Text className="font-bold text-black">Add to Cart</Text>
                </Button>
              </DialogFooter>
            </>
          ) : isAddingProduct ? (
            <AddProductForm
              barcode={scannedDetails.result.data}
              barcodeType={scannedDetails.result.type}
              onSave={handleSaveNewProduct}
              onCancel={() => setIsAddingProduct(false)}
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="text-destructive">Product Not Found</DialogTitle>
                <DialogDescription selectable>
                  No match for {scannedDetails.result.type.toUpperCase()}:{' '}
                  {scannedDetails.result.data}
                </DialogDescription>
              </DialogHeader>

              <DialogFooter className="flex-row gap-3">
                <Button variant="outline" className="flex-1" onPress={onClose}>
                  <Text>Scan Again</Text>
                </Button>
                <Button
                  variant={canEdit ? 'default' : 'secondary'}
                  className="flex-1"
                  onPress={() =>
                    requireAuth(() => setIsAddingProduct(true), 'add new products')
                  }
                >
                  {!canEdit && <Lock size={14} color="#71717a" />}
                  <Text>
                    {canEdit
                      ? 'Add Product'
                      : isAuthenticated
                        ? 'Pending Approval'
                        : 'Sign in to Add'}
                  </Text>
                </Button>
              </DialogFooter>
            </>
          )}
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}
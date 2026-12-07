import * as Haptics from 'expo-haptics';
import { Lock, ShoppingCart } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ProductDialogHeader } from '@/components/products/product-dialog-header';
import { ProductStorePricesSection } from '@/components/products/product-store-prices-section';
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
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';
import { useOffProductImage } from '@/hooks/use-off-product-image';
import { analyzeProductPrices, formatProductSize } from '@/lib/product-pricing';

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
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();
  const { imageUrl: offImageUrl, clearImage: clearOffImage } = useOffProductImage(
    scannedDetails?.result.data
  );

  useEffect(() => {
    setIsAddingProduct(false);
    setIsAddingPrice(false);
    resetKeyboardOffset();
  }, [scannedDetails?.result.data, resetKeyboardOffset]);

  const liveProduct = scannedDetails?.product
    ? (products.find((p) => p.id === scannedDetails.product?.id) ?? scannedDetails.product)
    : null;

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

  const { sortedPrices, lowestEntry, headerEntry, uniqueStoreCount } =
    analyzeProductPrices(liveProduct?.prices ?? [], getVendorById, selectedVendorId);
  const sizeLabel = formatProductSize(liveProduct);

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
              <ProductDialogHeader
                name={liveProduct.name}
                imageUrl={offImageUrl}
                onImageError={clearOffImage}
                sizeLabel={sizeLabel}
                headerEntry={headerEntry}
                storeNameClassName="text-xs font-semibold"
              />

              <ScrollView
                className="my-4 max-h-full flex-shrink"
                nestedScrollEnabled
                showsVerticalScrollIndicator
              >
                <View className="gap-3 pr-1" onStartShouldSetResponder={() => true}>
                  <ProductStorePricesSection
                    sortedPrices={sortedPrices}
                    lowestEntry={lowestEntry}
                    selectedVendorId={selectedVendorId}
                    uniqueStoreCount={uniqueStoreCount}
                    canEdit={canEdit}
                    isAuthenticated={isAuthenticated}
                    onPressAddPrice={() =>
                      requireAuth(() => setIsAddingPrice(true), 'add or update store prices')
                    }
                  />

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

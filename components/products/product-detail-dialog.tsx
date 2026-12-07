import * as Haptics from 'expo-haptics';
import { ShoppingCart } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ProductDialogHeader } from '@/components/products/product-dialog-header';
import { ProductStorePricesSection } from '@/components/products/product-store-prices-section';
import { AddVendorPriceForm } from '@/components/scanner/add-vendor-price-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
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

type ProductDetailDialogProps = {
  product: Product | null;
  onClose: () => void;
};

export function ProductDetailDialog({ product, onClose }: ProductDetailDialogProps) {
  const { isAuthenticated, canEdit, requireAuth } = useAuth();
  const { products, getVendorById, upsertVendorPrice } = useProducts();
  const { addToCart, selectedVendorId } = useCart();
  const [isAddingPrice, setIsAddingPrice] = useState(false);
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();
  const { imageUrl: offImageUrl, clearImage: clearOffImage } = useOffProductImage(
    product?.barcodes[0]
  );

  useEffect(() => {
    setIsAddingPrice(false);
    resetKeyboardOffset();
  }, [product?.id, resetKeyboardOffset]);

  if (!product) return null;

  const liveProduct = products.find((p) => p.id === product.id) ?? product;

  const { sortedPrices, lowestEntry, headerEntry, uniqueStoreCount } =
    analyzeProductPrices(liveProduct.prices, getVendorById, selectedVendorId);
  const sizeLabel = formatProductSize(liveProduct);

  const handleSaveVendorPrice = async (data: {
    vendorName: string;
    vendorCategory?: VendorCategory;
    vendorLocation?: string;
    price: number;
    packCount?: number;
  }) => {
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
          {isAddingPrice ? (
            <AddVendorPriceForm
              productName={liveProduct.name}
              existingPrices={liveProduct.prices}
              onSave={handleSaveVendorPrice}
              onCancel={() => setIsAddingPrice(false)}
            />
          ) : (
            <>
              <ProductDialogHeader
                name={liveProduct.name}
                imageUrl={offImageUrl}
                onImageError={clearOffImage}
                sizeLabel={sizeLabel}
                headerEntry={headerEntry}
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

                  <View className="gap-1.5">
                    <Text className="text-xs font-semibold uppercase text-muted-foreground">
                      Barcodes ({liveProduct.barcodes.length})
                    </Text>
                    <View className="flex-row flex-wrap gap-1.5">
                      {liveProduct.barcodes.map((code) => (
                        <Badge key={code} variant="secondary">
                          <Text className="font-mono text-xs" selectable>
                            {code}
                          </Text>
                        </Badge>
                      ))}
                    </View>
                  </View>
                </View>
              </ScrollView>

              <DialogFooter className="mt-4 flex-row gap-3">
                <Button variant="outline" className="flex-1" onPress={onClose}>
                  <Text>Close</Text>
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
          )}
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

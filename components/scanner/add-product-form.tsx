import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button } from '@/components/ui/button';
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { Textarea } from '@/components/ui/textarea';
import { UnitSelect } from '@/components/unit-select';
import { VendorInput } from '@/components/vendor-input';
import { parseOpenFoodFactsQuantity } from '@/constants/product-units';
import { useProducts } from '@/context/products-context';
import { VendorCategory } from '@/data/mock-vendors';
import { useProductLookup } from '@/hooks/use-product-lookup';

type AddProductFormProps = {
  barcode: string;
  barcodeType: string;
  onSave: (data: {
    name: string;
    unitSize?: number | null;
    unit?: string | null;
    vendorName: string;
    vendorCategory?: VendorCategory;
    vendorLocation?: string;
    price: number;
    packCount?: number;
    details: string;
  }) => void;
  onCancel: () => void;
};

export function AddProductForm({
  barcode,
  barcodeType,
  onSave,
  onCancel,
}: AddProductFormProps) {
  const { vendors } = useProducts();
  const [name, setName] = useState('');
  const [unitSize, setUnitSize] = useState('');
  const [unit, setUnit] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorCategory, setVendorCategory] = useState<VendorCategory>('supermarket');
  const [vendorLocation, setVendorLocation] = useState('');
  const [price, setPrice] = useState('');
  const [packCount, setPackCount] = useState('1');
  const [details, setDetails] = useState('');

  const { lookupStatus, lookupBarcode } = useProductLookup();

  const loadingOpacity = useSharedValue(1);

  useEffect(() => {
    if (lookupStatus === 'loading') {
      loadingOpacity.value = withRepeat(withTiming(0.35, { duration: 600 }), -1, true);
    } else {
      loadingOpacity.value = 1;
    }
  }, [lookupStatus, loadingOpacity]);

  const loadingAnimatedStyle = useAnimatedStyle(() => ({
    opacity: loadingOpacity.value,
  }));

  useEffect(() => {
    let isMounted = true;

    lookupBarcode(barcode).then((offProduct) => {
      if (!isMounted || !offProduct) return;

      console.log('[Product Found]:', JSON.stringify(offProduct, null, 2));

      if (offProduct.name) {
        const formattedName = offProduct.name
          .toLowerCase()
          .replace(/(?:^|\s)\S/g, (char) => char.toUpperCase());
        setName((prev) => (prev.trim() ? prev : formattedName));
      }
      const parsedFromQuantity = parseOpenFoodFactsQuantity(offProduct.quantity);
      const parsedFromName =
        !parsedFromQuantity.quantity && !parsedFromQuantity.unit && offProduct.name
          ? parseOpenFoodFactsQuantity(offProduct.name)
          : { quantity: '', unit: '' };

      const resolvedQuantity = parsedFromQuantity.quantity || parsedFromName.quantity;
      const resolvedUnit = parsedFromQuantity.unit || parsedFromName.unit;

      if (resolvedQuantity) {
        setUnitSize((prev) => (prev.trim() ? prev : resolvedQuantity));
      }
      if (resolvedUnit) {
        setUnit((prev) => (prev ? prev : resolvedUnit));
      }
    });

    return () => {
      isMounted = false;
    };
  }, [barcode, lookupBarcode]);

  const matchedVendor = vendors.find(
    (v) => v.name.toLowerCase() === vendorName.trim().toLowerCase()
  );
  const isNewVendor = Boolean(vendorName.trim()) && !matchedVendor;

  const parsedPrice = parseFloat(price);
  const parsedUnitSize = parseFloat(unitSize);
  const parsedPackCount = parseInt(packCount, 10);
  const normalizedPackCount =
    !Number.isNaN(parsedPackCount) && parsedPackCount >= 1 ? parsedPackCount : 1;

  const isValid =
    Boolean(name.trim()) &&
    Boolean(vendorName.trim()) &&
    !Number.isNaN(parsedPrice) &&
    parsedPrice >= 0;

  const handleSubmit = () => {
    if (!isValid) return;
    onSave({
      name,
      unitSize: !Number.isNaN(parsedUnitSize) ? parsedUnitSize : null,
      unit: unit || null,
      vendorName,
      vendorCategory: isNewVendor ? vendorCategory : undefined,
      vendorLocation: isNewVendor ? vendorLocation : undefined,
      price: parsedPrice,
      packCount: normalizedPackCount,
      details,
    });
  };

  return (
    <>
      <DialogHeader className='gap-0'>
        <DialogTitle>Add New Product</DialogTitle>
        <DialogDescription className='mt-1'>
          Barcode: {barcode} ({barcodeType.toUpperCase()})
        </DialogDescription>
          {lookupStatus === 'loading' && (
            <Animated.View style={loadingAnimatedStyle}>
              <Text className="text-xs text-neutral-400">Looking up product info...</Text>
            </Animated.View>
          )}
          {lookupStatus === 'found' && (
            <Text className="text-xs text-green-400">Pre-filled from Open Food Facts Database</Text>
          )}
          {lookupStatus === 'not-found' && (
            <Text className="text-xs text-amber-400">Not in Open Food Facts</Text>
          )}
          {lookupStatus === 'error' && (
            <Text className="text-xs text-red-400">Lookup unavailable</Text>
          )}
      </DialogHeader>

      <ScrollView className="max-h-80" keyboardShouldPersistTaps="handled">
        <View className="gap-3 py-1">
          <View className="gap-1.5">
            <Label nativeID="product-name">Product Name *</Label>
            <Input
              aria-labelledby="product-name"
              placeholder="e.g. Kopiko Blanca Twin Pack"
              value={name}
              onChangeText={setName}
            />
          </View>

          <View className="flex-row gap-2">
            <View className="flex-1 gap-1.5">
              <Label nativeID="product-unit-size">Unit Size</Label>
              <Input
                aria-labelledby="product-unit-size"
                placeholder="e.g. 155"
                keyboardType="decimal-pad"
                value={unitSize}
                onChangeText={setUnitSize}
              />
            </View>
            <View className="flex-1 gap-1.5">
              <Label nativeID="product-unit">Unit</Label>
              <UnitSelect value={unit} onChange={setUnit} />
            </View>
          </View>

          <View className="gap-1.5">
            <Label nativeID="product-vendor">Shop / Supermarket *</Label>
            <VendorInput
              labelId="product-vendor"
              vendors={vendors}
              vendorName={vendorName}
              onChangeVendorName={setVendorName}
              vendorCategory={vendorCategory}
              onChangeVendorCategory={setVendorCategory}
              vendorLocation={vendorLocation}
              onChangeVendorLocation={setVendorLocation}
            />
          </View>

          <View className="flex-row gap-2">
            <View className="flex-1 gap-1.5">
              <Label nativeID="product-price">Price (₱) *</Label>
              <Input
                aria-labelledby="product-price"
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={price}
                onChangeText={setPrice}
              />
            </View>
            <View className="w-28 gap-1.5">
              <Label nativeID="product-pack">Bundle Qty</Label>
              <Input
                aria-labelledby="product-pack"
                placeholder="1"
                keyboardType="number-pad"
                value={packCount}
                onChangeText={setPackCount}
              />
            </View>
          </View>

          <View className="gap-1.5">
            <Label nativeID="product-details">Details</Label>
            <Textarea
              aria-labelledby="product-details"
              placeholder="Size, variant, or short description..."
              value={details}
              onChangeText={setDetails}
            />
          </View>
        </View>
      </ScrollView>

      <DialogFooter className="flex-row gap-3">
        <Button variant="outline" className="flex-1" onPress={onCancel}>
          <Text>Back</Text>
        </Button>
        <Button className="flex-1" disabled={!isValid} onPress={handleSubmit}>
          <Text>Save Product</Text>
        </Button>
      </DialogFooter>
    </>
  );
}
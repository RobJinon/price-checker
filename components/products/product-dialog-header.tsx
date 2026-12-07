import { Image, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { EnrichedPriceEntry } from '@/lib/product-pricing';

export type ProductDialogHeaderProps = {
  name: string;
  imageUrl: string | null;
  onImageError: () => void;
  sizeLabel: string;
  headerEntry: EnrichedPriceEntry | undefined;
  storeNameClassName?: string;
};

export function ProductDialogHeader({
  name,
  imageUrl,
  onImageError,
  sizeLabel,
  headerEntry,
  storeNameClassName = 'text-xs font-medium text-foreground',
}: ProductDialogHeaderProps) {
  return (
    <DialogHeader>
      <View className="flex-col items-center gap-3">
        {imageUrl && (
          <View className="h-24 w-24 overflow-hidden rounded-2xl border border-border bg-white p-2">
            <Image
              source={{ uri: imageUrl }}
              className="h-full w-full"
              resizeMode="contain"
              onError={onImageError}
            />
          </View>
        )}

        <View className="w-full items-center gap-2">
          <DialogTitle className="text-center leading-snug">
            {name}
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
                <Text className={storeNameClassName}>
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
  );
}

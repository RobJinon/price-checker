import { Lock, Plus } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { VendorAvatar } from '@/components/vendor-avatar';
import { useAppTheme } from '@/context/theme-context';
import { EnrichedPriceEntry, formatUpdatedDate } from '@/lib/product-pricing';

export type ProductStorePricesSectionProps = {
  sortedPrices: EnrichedPriceEntry[];
  lowestEntry: EnrichedPriceEntry | undefined;
  selectedVendorId: string | null;
  uniqueStoreCount: number;
  canEdit: boolean;
  isAuthenticated: boolean;
  onPressAddPrice: () => void;
};

export function ProductStorePricesSection({
  sortedPrices,
  lowestEntry,
  selectedVendorId,
  uniqueStoreCount,
  canEdit,
  isAuthenticated,
  onPressAddPrice,
}: ProductStorePricesSectionProps) {
  const { colors } = useAppTheme();
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-semibold uppercase text-muted-foreground">
          Prices by Store ( {uniqueStoreCount}{' '}
          {uniqueStoreCount === 1 ? 'store' : 'stores'} )
        </Text>
        <Pressable
          onPress={onPressAddPrice}
          className="flex-row items-center gap-1 rounded-full bg-secondary px-2.5 py-1 active:opacity-75"
        >
          {canEdit ? (
            <Plus size={13} color={colors.brandText} />
          ) : (
            <Lock size={12} color={colors.mutedForeground} />
          )}
          <Text
            className={
              canEdit
                ? 'text-xs font-semibold text-brand-text'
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
                    ? 'border-primary/30 bg-primary/10'
                    : 'border-border/60 bg-secondary/50'
                }`}
              >
                <View className="flex-1 flex-row items-center gap-2.5 pr-3">
                  <VendorAvatar
                    name={entry.vendor?.name ?? 'Unknown Store'}
                    logoUrl={entry.vendor?.logoUrl}
                    size="sm"
                  />
                  <View className="flex-1 gap-0.5">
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
                        <View className="rounded-full bg-primary/20 px-2 py-0">
                          <Text className="text-[10px] font-bold text-brand-text">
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
                </View>

                <View className="shrink-0 items-end">
                  <Text
                    className={`font-mono text-base font-extrabold ${
                      isBest ? 'text-brand-text' : 'text-foreground'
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
  );
}

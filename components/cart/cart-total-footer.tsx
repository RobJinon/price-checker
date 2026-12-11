import { View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { VendorAvatar } from '@/components/vendor-avatar';
import { Vendor } from '@/data/mock-vendors';

export type CartTotalFooterProps = {
  totalAmount: number;
  totalItemsCount: number;
  activeVendor: Vendor | undefined;
};

export function CartTotalFooter({
  totalAmount,
  totalItemsCount,
  activeVendor,
}: CartTotalFooterProps) {
  return (
    <View className="border-t border-border bg-card px-4 py-3.5">
      <View className="flex-row items-center justify-between gap-3">
        <View>
          <Text className="text-xs text-muted-foreground">
            Estimated Total ({totalItemsCount}{' '}
            {totalItemsCount === 1 ? 'unit' : 'units'})
          </Text>
          <Text className="font-mono text-2xl font-bold text-brand-text">
            ₱{totalAmount.toFixed(2)}
          </Text>
        </View>

        {activeVendor ? (
          <Badge
            variant="secondary"
            className="max-w-[55%] flex-row items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3"
          >
            <VendorAvatar
              name={activeVendor.name}
              logoUrl={activeVendor.logoUrl}
              size="xs"
            />
            <Text
              numberOfLines={1}
              className="shrink text-xs font-semibold text-foreground"
            >
              {activeVendor.name}
            </Text>
          </Badge>
        ) : (
          <Badge variant="secondary" className="rounded-full px-3 py-1.5">
            <Text className="text-xs font-semibold text-foreground">
              No Store Selected
            </Text>
          </Badge>
        )}
      </View>
    </View>
  );
}

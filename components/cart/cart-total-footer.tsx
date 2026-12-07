import { View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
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
      <View className="flex-row items-center justify-between">
        <View>
          <Text className="text-xs text-muted-foreground">
            Estimated Total ({totalItemsCount}{' '}
            {totalItemsCount === 1 ? 'unit' : 'units'})
          </Text>
          <Text className="font-mono text-2xl font-bold text-emerald-500">
            ₱{totalAmount.toFixed(2)}
          </Text>
        </View>

        <Badge variant="secondary" className="rounded-full px-3 py-1.5">
          <Text className="text-xs font-semibold text-foreground">
            {activeVendor ? activeVendor.name : 'No Store Selected'}
          </Text>
        </Badge>
      </View>
    </View>
  );
}

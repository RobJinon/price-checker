import { Store } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { VendorAvatar } from '@/components/vendor-avatar';
import { useAppTheme } from '@/context/theme-context';
import { Vendor } from '@/data/mock-vendors';

export type ActiveStoreBannerProps = {
  activeVendor: Vendor | undefined;
  onPressChange: () => void;
};

export function ActiveStoreBanner({
  activeVendor,
  onPressChange,
}: ActiveStoreBannerProps) {
  const { colors } = useAppTheme();
  return (
    <View className="border-b border-border bg-secondary/30 px-4 py-3">
      <Text className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Shopping At
      </Text>
      <Pressable
        onPress={onPressChange}
        className="flex-row items-center justify-between rounded-xl border border-border bg-white dark:bg-background px-3.5 py-2.5 active:opacity-80"
      >
        <View className="flex-1 flex-row items-center gap-3 pr-2">
          {activeVendor ? (
            <VendorAvatar
              name={activeVendor.name}
              logoUrl={activeVendor.logoUrl}
              size="md"
            />
          ) : (
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/15">
              <Store size={18} color={colors.brandText} />
            </View>
          )}
          <View className="flex-1">
            <Text
              numberOfLines={1}
              className="text-sm font-semibold text-foreground"
            >
              {activeVendor ? activeVendor.name : 'Select a store / vendor'}
            </Text>
            <Text
              numberOfLines={1}
              className="text-xs text-muted-foreground"
            >
              {activeVendor?.location
                ? activeVendor.location
                : 'Prices update automatically based on selected store'}
            </Text>
          </View>
        </View>

        <Badge variant="secondary" className="rounded-full px-2.5 py-1">
          <Text className="text-xs font-medium text-foreground">Change</Text>
        </Badge>
      </Pressable>
    </View>
  );
}

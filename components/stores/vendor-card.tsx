import * as Haptics from 'expo-haptics';
import { MapPin, Package, Pencil, Trash2 } from 'lucide-react-native';
import { useRef } from 'react';
import { Pressable, View } from 'react-native';
import ReanimatedSwipeable, {
  SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { VendorAvatar } from '@/components/vendor-avatar';
import { useAuth } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import { Vendor, VENDOR_CATEGORIES } from '@/data/mock-vendors';

type VendorCardProps = {
  vendor: Vendor;
  productCount: number;
  readOnly?: boolean;
  canDelete?: boolean;
  onEdit: (vendor: Vendor) => void;
  onDelete: (vendor: Vendor) => void;
};

export function VendorCard({
  vendor,
  productCount,
  readOnly = false,
  canDelete,
  onEdit,
  onDelete,
}: VendorCardProps) {
  const { colors } = useAppTheme();
  const { canEdit, canDeleteVendor } = useAuth();
  const swipeableRef = useRef<SwipeableMethods>(null);
  const swipeEnabled = canEdit && !readOnly;
  const deleteEnabled = swipeEnabled && (canDelete ?? canDeleteVendor);

  const categoryLabel =
    VENDOR_CATEGORIES.find((c) => c.value === vendor.category)?.label ?? vendor.category;

  const handleEdit = () => {
    if (!swipeEnabled) return;
    swipeableRef.current?.close();
    onEdit(vendor);
  };

  const handleDelete = () => {
    if (!deleteEnabled) return;
    swipeableRef.current?.close();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    onDelete(vendor);
  };

  const renderRightActions = () => (
    <View className="flex-row items-stretch pl-2">
      <Pressable
        onPress={handleEdit}
        accessibilityLabel="Edit store"
        className={`w-16 items-center justify-center gap-1 bg-secondary active:opacity-80 ${
          deleteEnabled ? 'rounded-l-xl' : 'rounded-xl'
        }`}
      >
        <Pencil size={16} color="#e4e4e7" />
        <Text className="text-[11px] font-semibold text-secondary-foreground">Edit</Text>
      </Pressable>

      {deleteEnabled && (
        <Pressable
          onPress={handleDelete}
          accessibilityLabel="Delete store"
          className="w-16 items-center justify-center gap-1 rounded-r-xl bg-destructive active:opacity-80"
        >
          <Trash2 size={16} color="#ffffff" />
          <Text className="text-[11px] font-semibold text-white">Delete</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      friction={2}
      rightThreshold={40}
      overshootRight={false}
      enabled={swipeEnabled}
      renderRightActions={swipeEnabled ? renderRightActions : undefined}
    >
      <View className="gap-2.5 rounded-xl border border-border bg-card p-4">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 flex-row items-start gap-3">
            <VendorAvatar
              name={vendor.name}
              logoUrl={vendor.logoUrl}
              size="md"
            />
            <View className="flex-1 gap-1">
              <Text className="text-base font-bold text-card-foreground" numberOfLines={2}>
                {vendor.name}
              </Text>
              {Boolean(vendor.description) && (
                <Text className="text-xs leading-relaxed text-muted-foreground" numberOfLines={2}>
                  {vendor.description}
                </Text>
              )}
            </View>
          </View>

          <Badge variant="secondary">
            <Text>{categoryLabel}</Text>
          </Badge>
        </View>

        <View className="flex-row items-center justify-between gap-2 border-t border-border pt-2.5">
          <View className="flex-1 flex-col gap-1">
            {Boolean(vendor.location) && (
              <View className="flex-row items-center gap-1.5">
                <MapPin size={13} color={colors.brandText} />
                <Text className="flex-1 text-xs font-medium text-muted-foreground" numberOfLines={1}>
                  {vendor.location}
                </Text>
              </View>
            )}

            <View className="flex-row items-center gap-1 self-start rounded-md bg-secondary px-2 py-0.5">
              <Package size={12} color="#71717a" />
              <Text className="text-[11px] text-secondary-foreground">
                {productCount} {productCount === 1 ? 'item' : 'items'} tracked
              </Text>
            </View>
          </View>
        </View>
      </View>
    </ReanimatedSwipeable>
  );
}

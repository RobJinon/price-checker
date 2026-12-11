import * as Haptics from 'expo-haptics';
import { Pressable, ScrollView, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { Vendor } from '@/data/mock-vendors';

export type StorePickerDialogProps = {
  open: boolean;
  vendors: Vendor[];
  selectedVendorId: string | null;
  onOpenChange: (open: boolean) => void;
  onSelectVendor: (vendorId: string) => void;
};

export function StorePickerDialog({
  open,
  vendors,
  selectedVendorId,
  onOpenChange,
  onSelectVendor,
}: StorePickerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[75vh] w-[92vw] max-w-md">
        <DialogHeader>
          <DialogTitle>Select Store / Vendor</DialogTitle>
          <DialogDescription>
            Cart prices will match the store you are currently shopping at.
          </DialogDescription>
        </DialogHeader>

        <ScrollView className="max-h-96" showsVerticalScrollIndicator={false}>
          <View className="gap-2">
            {vendors.map((vendor) => {
              const isSelected = vendor.id === selectedVendorId;
              return (
                <Pressable
                  key={vendor.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    onSelectVendor(vendor.id);
                    onOpenChange(false);
                  }}
                  className={`flex-row items-center justify-between rounded-xl border px-4 py-3 ${
                    isSelected
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-card'
                  }`}
                >
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-semibold text-foreground">
                      {vendor.name}
                    </Text>
                    {Boolean(vendor.location) && (
                      <Text className="text-xs text-muted-foreground">
                        {vendor.location}
                      </Text>
                    )}
                  </View>
                  {isSelected && (
                    <Badge className="bg-primary">
                      <Text className="text-xs font-bold text-primary-foreground">
                        Active
                      </Text>
                    </Badge>
                  )}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </DialogContent>
    </Dialog>
  );
}

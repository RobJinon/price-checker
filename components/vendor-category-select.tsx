import {
  Building2,
  Check,
  ChevronDown,
  Globe,
  Pill,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { VENDOR_CATEGORIES, VendorCategory } from '@/data/mock-vendors';

type VendorCategorySelectProps = {
  value: VendorCategory;
  onChange: (value: VendorCategory) => void;
  placeholder?: string;
};

function CategoryIcon({
  category,
  color = '#9ca3af',
  size = 15,
}: {
  category: string;
  color?: string;
  size?: number;
}) {
  switch (category) {
    case 'supermarket':
    case 'grocery':
      return <ShoppingCart size={size} color={color} />;
    case 'wet_market':
    case 'public_market':
      return <ShoppingBag size={size} color={color} />;
    case 'sari_sari':
    case 'convenience_store':
      return <Store size={size} color={color} />;
    case 'pharmacy':
    case 'drugstore':
      return <Pill size={size} color={color} />;
    case 'online':
    case 'ecommerce':
      return <Globe size={size} color={color} />;
    case 'department_store':
    case 'mall':
      return <Building2 size={size} color={color} />;
    default:
      return <Tag size={size} color={color} />;
  }
}

export function VendorCategorySelect({
  value,
  onChange,
  placeholder = 'Select category',
}: VendorCategorySelectProps) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);

  const selectedOption = VENDOR_CATEGORIES.find((c) => c.value === value);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        className="h-10 flex-row items-center justify-between rounded-md border border-input bg-background px-3"
      >
        {selectedOption ? (
          <View className="flex-1 flex-row items-center gap-2 pr-2">
            <CategoryIcon category={selectedOption.value} />
            <Text numberOfLines={1} className="flex-1 text-sm text-foreground">
              {selectedOption.label}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={1} className="flex-1 pr-2 text-sm text-muted-foreground">
            {placeholder}
          </Text>
        )}
        <ChevronDown size={16} color="#9ca3af" />
      </Pressable>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[90vw] max-w-sm gap-2 p-4">
          <DialogHeader>
            <DialogTitle className="text-base">Select Store Category</DialogTitle>
          </DialogHeader>

          <ScrollView keyboardShouldPersistTaps="handled" className="max-h-80 pt-1">
            {VENDOR_CATEGORIES.map((cat) => {
              const isSelected = value === cat.value;
              return (
                <Pressable
                  key={cat.value}
                  onPress={() => {
                    onChange(cat.value);
                    setOpen(false);
                  }}
                  className={`flex-row items-center justify-between rounded-md px-2.5 py-2.5 ${
                    isSelected ? 'bg-secondary' : 'active:bg-secondary/60'
                  }`}
                >
                  <View className="flex-row items-center gap-2.5">
                    <View
                      className={`h-7 w-7 items-center justify-center rounded ${
                        isSelected ? 'bg-background' : 'bg-muted/70'
                      }`}
                    >
                      <CategoryIcon
                        category={cat.value}
                        color={isSelected ? colors.brandText : colors.mutedForeground}
                      />
                    </View>
                    <Text
                      className={`text-sm ${
                        isSelected
                          ? 'font-semibold text-foreground'
                          : 'text-foreground'
                      }`}
                    >
                      {cat.label}
                    </Text>
                  </View>
                  {isSelected && <Check size={16} color={colors.brandText} />}
                </Pressable>
              );
            })}
          </ScrollView>
        </DialogContent>
      </Dialog>
    </>
  );
}
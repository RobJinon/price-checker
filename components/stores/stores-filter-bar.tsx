import { Search, X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { VENDOR_CATEGORIES, VendorCategory } from '@/data/mock-vendors';

export type StoresFilterBarProps = {
  searchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  selectedCategory: VendorCategory | 'all';
  onSelectCategory: (category: VendorCategory | 'all') => void;
  totalVendorsCount: number;
};

export function StoresFilterBar({
  searchQuery,
  onChangeSearchQuery,
  selectedCategory,
  onSelectCategory,
  totalVendorsCount,
}: StoresFilterBarProps) {
  return (
    <View className="gap-2.5 border-b border-border px-4 py-3">
      <View className="relative justify-center">
        <View className="absolute left-3 z-10">
          <Search size={16} color="#71717a" />
        </View>
        <Input
          className="bg-white pl-9 pr-9 dark:bg-input/30"
          placeholder="Search store name, location, or description..."
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
        />
        {searchQuery.length > 0 && (
          <Pressable
            onPress={() => onChangeSearchQuery('')}
            className="absolute right-3 z-10 p-1"
          >
            <X size={16} color="#71717a" />
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-1.5">
          <Pressable
            onPress={() => onSelectCategory('all')}
            className={`rounded-full border px-3 py-1 ${
              selectedCategory === 'all'
                ? 'border-primary bg-primary'
                : 'border-border bg-secondary'
            }`}
          >
            <Text
              className={`text-xs ${
                selectedCategory === 'all'
                  ? 'font-semibold text-primary-foreground'
                  : 'text-secondary-foreground'
              }`}
            >
              All ({totalVendorsCount})
            </Text>
          </Pressable>

          {VENDOR_CATEGORIES.map((cat) => {
            const selected = selectedCategory === cat.value;
            return (
              <Pressable
                key={cat.value}
                onPress={() => onSelectCategory(cat.value)}
                className={`rounded-full border px-3 py-1 ${
                  selected
                    ? 'border-primary bg-primary'
                    : 'border-border bg-secondary'
                }`}
              >
                <Text
                  className={`text-xs ${
                    selected
                      ? 'font-semibold text-primary-foreground'
                      : 'text-secondary-foreground'
                  }`}
                >
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

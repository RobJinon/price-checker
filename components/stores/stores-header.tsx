import { Lock, Plus } from 'lucide-react-native';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export type StoresHeaderProps = {
  totalStoresCount: number;
  canEdit: boolean;
  onPressAddStore: () => void;
};

export function StoresHeader({
  totalStoresCount,
  canEdit,
  onPressAddStore,
}: StoresHeaderProps) {
  return (
    <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
      <View>
        <Text className="text-xl font-bold text-foreground">Stores & Vendors</Text>
        <Text className="text-xs text-muted-foreground">
          {totalStoresCount} {totalStoresCount === 1 ? 'store' : 'stores'} tracked
        </Text>
      </View>
      <Button
        size="sm"
        variant={canEdit ? 'default' : 'outline'}
        onPress={onPressAddStore}
      >
        {canEdit ? <Icon as={Plus} size={16} /> : <Lock size={14} color="#71717a" />}
        <Text>Add Store</Text>
      </Button>
    </View>
  );
}

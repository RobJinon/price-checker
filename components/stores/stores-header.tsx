import { Lock, Plus, Store } from 'lucide-react-native';

import { ScreenHeader } from '@/components/screen-header';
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
    <ScreenHeader
      icon={Store}
      eyebrow={`Directory • ${totalStoresCount} ${totalStoresCount === 1 ? 'store' : 'stores'}`}
      title="Stores & Vendors"
      right={
        <Button
          size="sm"
          variant={canEdit ? 'default' : 'outline'}
          className="rounded-full px-3.5"
          onPress={onPressAddStore}
        >
          {canEdit ? <Icon as={Plus} size={15} /> : <Lock size={14} color="#71717a" />}
          <Text className="text-xs font-bold">Add Store</Text>
        </Button>
      }
    />
  );
}

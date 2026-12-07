import { CheckSquare, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

export type CartHeaderProps = {
  itemsCount: number;
  selectedCount: number;
  isSelectionMode: boolean;
  onToggleSelectionMode: () => void;
  onToggleSelectAll: () => void;
  onBulkRemove: () => void;
  onConfirmClear: () => void;
};

export function CartHeader({
  itemsCount,
  selectedCount,
  isSelectionMode,
  onToggleSelectionMode,
  onToggleSelectAll,
  onBulkRemove,
  onConfirmClear,
}: CartHeaderProps) {
  return (
    <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
      <View>
        <Text className="text-xl font-bold text-foreground">Shopping Cart</Text>
        <Text className="text-xs text-muted-foreground">
          {isSelectionMode
            ? `${selectedCount} of ${itemsCount} selected`
            : `${itemsCount} ${itemsCount === 1 ? 'item' : 'items'} • Active trip`}
        </Text>
      </View>

      {itemsCount > 0 && (
        <View className="flex-row items-center gap-1.5">
          {isSelectionMode ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                onPress={onToggleSelectAll}
                className="rounded-full px-2.5"
              >
                <Text className="text-xs font-medium text-foreground">
                  {selectedCount === itemsCount ? 'None' : 'All'}
                </Text>
              </Button>

              <Button
                size="sm"
                variant="destructive"
                disabled={selectedCount === 0}
                onPress={onBulkRemove}
                className="flex-row items-center gap-1 rounded-full px-3"
              >
                <Trash2 size={13} color="#ffffff" />
                <Text className="text-xs font-semibold text-white">
                  Remove ({selectedCount})
                </Text>
              </Button>

              <Button
                size="sm"
                variant="ghost"
                onPress={onToggleSelectionMode}
                className="rounded-full px-2.5"
              >
                <Text className="text-xs font-medium text-muted-foreground">Done</Text>
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onPress={onToggleSelectionMode}
                className="flex-row items-center gap-1.5 rounded-full px-3"
              >
                <CheckSquare size={13} color="#a1a1aa" />
                <Text className="text-xs font-medium text-foreground">Select</Text>
              </Button>

              <Button
                size="sm"
                variant="ghost"
                onPress={onConfirmClear}
                className="flex-row items-center gap-1.5 rounded-full px-2.5"
              >
                <Trash2 size={14} color="#ef4444" />
                <Text className="text-xs font-medium text-destructive">Clear</Text>
              </Button>
            </>
          )}
        </View>
      )}
    </View>
  );
}

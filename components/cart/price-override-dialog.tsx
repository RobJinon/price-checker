import { useEffect, useState } from 'react';
import Animated from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { CartItem } from '@/context/cart-context';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';

export type PriceOverrideDialogProps = {
  item: CartItem | null;
  initialPrice: number;
  onClose: () => void;
  onSave: (itemId: string, price: number | undefined) => void;
};

export function PriceOverrideDialog({
  item,
  initialPrice,
  onClose,
  onSave,
}: PriceOverrideDialogProps) {
  const [priceDraft, setPriceDraft] = useState('');
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();

  useEffect(() => {
    if (item) {
      setPriceDraft(initialPrice > 0 ? String(initialPrice) : '');
      resetKeyboardOffset();
    }
  }, [item, initialPrice, resetKeyboardOffset]);

  if (!item) return null;

  const handleSave = () => {
    const parsed = parseFloat(priceDraft);
    if (priceDraft.trim() === '' || Number.isNaN(parsed)) {
      onSave(item.id, undefined);
    } else if (parsed >= 0) {
      onSave(item.id, parsed);
    }
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-full w-[90vw] max-w-sm border-0 bg-transparent p-0 shadow-none">
        <Animated.View
          style={animatedDialogStyle}
          className="gap-4 rounded-lg border border-border bg-background p-6 shadow-lg"
        >
          <DialogHeader>
            <DialogTitle>Set Unit Price</DialogTitle>
            <DialogDescription>
              Enter the shelf price (per piece or per{' '}
              {item.unit ?? 'kg'}). Leave blank to reset.
            </DialogDescription>
          </DialogHeader>

          <Input
            keyboardType="decimal-pad"
            placeholder="0.00"
            value={priceDraft}
            onChangeText={setPriceDraft}
            autoFocus
          />

          <DialogFooter className="flex-row gap-2.5">
            <Button
              size="sm"
              variant="outline"
              onPress={onClose}
              className="flex-1"
            >
              <Text>Cancel</Text>
            </Button>
            <Button size="sm" onPress={handleSave} className="flex-1">
              <Text>Save Price</Text>
            </Button>
          </DialogFooter>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

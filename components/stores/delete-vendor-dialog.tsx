import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { Vendor } from '@/data/mock-vendors';

export type DeleteVendorDialogProps = {
  vendor: Vendor | null;
  productCount: number;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteVendorDialog({
  vendor,
  productCount,
  onCancel,
  onConfirm,
}: DeleteVendorDialogProps) {
  if (!vendor) return null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent className="w-[90vw] max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-destructive">Delete Store</DialogTitle>
          <DialogDescription>
            Remove "{vendor.name}"? Any product prices recorded under this store (
            {productCount} {productCount === 1 ? 'item' : 'items'}) will also be
            removed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-row gap-3">
          <Button variant="outline" className="flex-1" onPress={onCancel}>
            <Text>Cancel</Text>
          </Button>
          <Button variant="destructive" className="flex-1" onPress={onConfirm}>
            <Text>Delete</Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

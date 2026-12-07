import { useCallback, useEffect, useState } from 'react';

import { useProductLookup } from '@/hooks/use-product-lookup';

export function useOffProductImage(barcode?: string | null) {
  const { lookupBarcode } = useProductLookup();
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    setImageUrl(null);
    if (!barcode) return;

    let isMounted = true;
    lookupBarcode(barcode).then((offProduct) => {
      if (isMounted) {
        setImageUrl(offProduct?.imageUrl ?? null);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [barcode, lookupBarcode]);

  const clearImage = useCallback(() => {
    setImageUrl(null);
  }, []);

  return {
    imageUrl,
    clearImage,
  };
}

import { Product, VendorPrice } from '@/data/mock-products';
import { Vendor } from '@/data/mock-vendors';

export type EnrichedPriceEntry = VendorPrice & {
  packCount: number;
  unitPrice: number;
  vendor: Vendor | undefined;
};

export type ProductPriceAnalysis = {
  pricesByUnitPrice: EnrichedPriceEntry[];
  sortedPrices: EnrichedPriceEntry[];
  lowestEntry: EnrichedPriceEntry | undefined;
  currentVendorEntry: EnrichedPriceEntry | undefined;
  headerEntry: EnrichedPriceEntry | undefined;
  uniqueStoreCount: number;
  optionCount: number;
};

export function formatUpdatedDate(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(`${dateString.split('T')[0]}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatProductSize(product?: Pick<Product, 'unitSize' | 'unit'> | null): string {
  if (!product) return '';
  return [product.unitSize, product.unit]
    .filter((value) => value !== null && value !== undefined && value !== '')
    .join(' ');
}

export function analyzeProductPrices(
  prices: VendorPrice[],
  getVendorById: (vendorId: string) => Vendor | undefined,
  selectedVendorId?: string | null
): ProductPriceAnalysis {
  const pricesByUnitPrice: EnrichedPriceEntry[] = [...prices]
    .map((entry) => {
      const packCount = entry.packCount ?? 1;
      return {
        ...entry,
        packCount,
        unitPrice: entry.price / packCount,
        vendor: getVendorById(entry.vendorId),
      };
    })
    .sort((a, b) => a.unitPrice - b.unitPrice);

  const lowestEntry = pricesByUnitPrice[0];
  const sortedPrices = selectedVendorId
    ? [...pricesByUnitPrice].sort((a, b) => {
        const aSelected = a.vendorId === selectedVendorId ? 0 : 1;
        const bSelected = b.vendorId === selectedVendorId ? 0 : 1;
        return aSelected - bSelected;
      })
    : pricesByUnitPrice;

  const currentVendorEntry = selectedVendorId
    ? sortedPrices.find((entry) => entry.vendorId === selectedVendorId)
    : undefined;

  const headerEntry = currentVendorEntry ?? lowestEntry;
  const uniqueStoreCount = new Set(sortedPrices.map((entry) => entry.vendorId)).size;
  const optionCount = sortedPrices.length;

  return {
    pricesByUnitPrice,
    sortedPrices,
    lowestEntry,
    currentVendorEntry,
    headerEntry,
    uniqueStoreCount,
    optionCount,
  };
}

export function formatPriceComparisonLabel(storeCount: number, optionCount: number): string {
  if (storeCount === 0) return 'No stores listed';
  return `Compared across ${storeCount} ${storeCount === 1 ? 'store' : 'stores'}${
    optionCount > storeCount ? ` (${optionCount} options)` : ''
  }`;
}

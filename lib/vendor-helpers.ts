import { Product } from '@/data/mock-products';
import { Vendor, VendorCategory } from '@/data/mock-vendors';

export function countProductsByVendor(products: Product[]): Record<string, number> {
  const counts: Record<string, number> = {};
  products.forEach((product) => {
    product.prices.forEach((entry) => {
      counts[entry.vendorId] = (counts[entry.vendorId] ?? 0) + 1;
    });
  });
  return counts;
}

export function filterAndSortVendors(
  vendors: Vendor[],
  searchQuery: string,
  selectedCategory: VendorCategory | 'all'
): Vendor[] {
  const query = searchQuery.trim().toLowerCase();
  return vendors
    .filter((vendor) => {
      const matchesCategory =
        selectedCategory === 'all' || vendor.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!query) return true;

      return (
        vendor.name.toLowerCase().includes(query) ||
        vendor.location.toLowerCase().includes(query) ||
        vendor.description.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

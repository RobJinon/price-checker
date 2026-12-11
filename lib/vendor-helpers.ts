import { Product } from '@/data/mock-products';
import { Vendor, VendorCategory } from '@/data/mock-vendors';

export const VENDOR_LOGOS_BUCKET = 'vendor-logos';

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function getVendorInitials(name?: string | null): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) return 'ST';

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  const single = parts[0] ?? trimmed;
  const alnum = single.replace(/[^a-zA-Z0-9]/g, '');
  const source = alnum.length > 0 ? alnum : single;
  return source.slice(0, 2).toUpperCase();
}

export function normalizeVendorLogoUrl(rawUrl?: string | null): string | null {
  const trimmed = rawUrl?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

export function isValidVendorLogoUrl(rawUrl?: string | null): boolean {
  const normalized = normalizeVendorLogoUrl(rawUrl);
  if (!normalized || !/^https?:\/\/.+/i.test(normalized)) {
    return false;
  }

  try {
    const parsed = new URL(normalized);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function extractVendorLogoStoragePath(
  logoUrl?: string | null
): string | null {
  const normalized = normalizeVendorLogoUrl(logoUrl);
  if (!normalized) return null;

  try {
    const parsed = new URL(normalized);
    const markers = [
      `/storage/v1/object/public/${VENDOR_LOGOS_BUCKET}/`,
      `/storage/v1/object/sign/${VENDOR_LOGOS_BUCKET}/`,
    ];

    for (const marker of markers) {
      const idx = parsed.pathname.indexOf(marker);
      if (idx >= 0) {
        const rawPath = parsed.pathname
          .slice(idx + marker.length)
          .replace(/^\/+/, '');
        const decoded = decodeURIComponent(rawPath);
        return decoded.length > 0 ? decoded : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function decodeBase64ToArrayBuffer(rawBase64: string): ArrayBuffer {
  const cleaned = rawBase64
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  if (!cleaned) {
    return new ArrayBuffer(0);
  }

  const paddingMatch = cleaned.match(/=+$/);
  const paddingLength = paddingMatch ? paddingMatch[0].length : 0;
  if (cleaned.length % 4 !== 0 || paddingLength > 2) {
    throw new Error('Invalid base64 image payload.');
  }

  const outputLength = (cleaned.length / 4) * 3 - paddingLength;
  const bytes = new Uint8Array(outputLength);

  let byteIndex = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c1 = BASE64_ALPHABET.indexOf(cleaned[i]);
    const c2 = BASE64_ALPHABET.indexOf(cleaned[i + 1]);
    const ch3 = cleaned[i + 2];
    const ch4 = cleaned[i + 3];
    const c3 = ch3 === '=' ? 0 : BASE64_ALPHABET.indexOf(ch3);
    const c4 = ch4 === '=' ? 0 : BASE64_ALPHABET.indexOf(ch4);

    if (c1 < 0 || c2 < 0 || (ch3 !== '=' && c3 < 0) || (ch4 !== '=' && c4 < 0)) {
      throw new Error('Invalid base64 character in image payload.');
    }

    const triplet = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (byteIndex < outputLength) bytes[byteIndex++] = (triplet >> 16) & 0xff;
    if (byteIndex < outputLength) bytes[byteIndex++] = (triplet >> 8) & 0xff;
    if (byteIndex < outputLength) bytes[byteIndex++] = triplet & 0xff;
  }

  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}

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

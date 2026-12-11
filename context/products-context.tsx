import { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { useAuth } from '@/context/auth-context';
import { Product } from '@/data/mock-products';
import { Vendor, VendorCategory } from '@/data/mock-vendors';
import { PickedVendorLogo } from '@/hooks/use-vendor-logo-picker';
import { isValidVendorLogoUrl, normalizeVendorLogoUrl } from '@/lib/vendor-helpers';
import {
  deleteVendorLogoByUrl,
  uploadVendorLogo,
} from '@/services/vendor-logo-storage';
import { supabase } from '@/utils/supabase';

export type NewVendorInput = {
  name: string;
  category?: VendorCategory;
  description?: string;
  location?: string;
  logoUrl?: string | null;
  logoFile?: PickedVendorLogo | null;
};
export type NewProductInput = {
  barcode: string;
  name: string;
  unitSize?: number | null;
  unit?: string | null;
  vendorName: string;
  vendorCategory?: VendorCategory;
  vendorLocation?: string;
  price: number;
  packCount?: number;
  details: string;
};

export type UpdateProductInput = {
  name: string;
  barcode?: string;
  unitSize?: number | null;
  unit?: string | null;
  details: string;
  vendorName?: string;
  vendorCategory?: VendorCategory;
  vendorLocation?: string;
  price?: number;
  packCount?: number;
};

type ProductsContextValue = {
  products: Product[];
  vendors: Vendor[];
  isLoading: boolean;
  refreshData: () => Promise<void>;
  getVendorById: (vendorId: string) => Vendor | undefined;
  findOrCreateVendor: (input: NewVendorInput) => Promise<Vendor>;
  addVendor: (input: NewVendorInput) => Promise<Vendor>;
  updateVendor: (vendorId: string, input: NewVendorInput) => Promise<void>;
  deleteVendor: (vendorId: string) => Promise<void>;
  findProductByBarcode: (rawBarcode: string) => Product | null;
  addProduct: (input: NewProductInput) => Promise<Product>;
  updateProduct: (productId: string, input: UpdateProductInput) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  upsertVendorPrice: (
    productId: string,
    vendorInput: NewVendorInput,
    price: number,
    packCount?: number
  ) => Promise<void>;
};

const ProductsContext = createContext<ProductsContextValue | null>(null);

function buildVendorId(name: string, existingIds: Set<string>): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const baseId = `ven_${slug || Date.now()}`;
  if (!existingIds.has(baseId)) return baseId;

  let counter = 2;
  while (existingIds.has(`${baseId}_${counter}`)) {
    counter += 1;
  }
  return `${baseId}_${counter}`;
}

type VendorDbRow = {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  location?: string | null;
  logo_url?: string | null;
};

function mapVendorRow(row: VendorDbRow): Vendor {
  return {
    id: row.id,
    name: row.name,
    category: row.category as VendorCategory,
    description: row.description ?? '',
    location: row.location ?? '',
    logoUrl: normalizeVendorLogoUrl(row.logo_url),
  };
}

function resolveLogoUrlInput(rawUrl?: string | null): string | null {
  const normalized = normalizeVendorLogoUrl(rawUrl);
  if (normalized && !isValidVendorLogoUrl(normalized)) {
    throw new Error('Please enter a valid http:// or https:// image URL.');
  }
  return normalized;
}

export function ProductsProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, canEdit, canDeleteProduct, canDeleteVendor } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const assertAuthenticated = useCallback(async () => {
    if (!isAuthenticated) {
      throw new Error('Authentication required. Please sign in with Google.');
    }
    if (!canEdit) {
      throw new Error('Your account is pending approval before making changes.');
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      throw new Error('Your session has expired. Please sign in with Google again.');
    }
  }, [isAuthenticated, canEdit]);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [vendorsRes, productsRes, pricesRes] = await Promise.all([
        supabase.from('vendors').select('*').order('name', { ascending: true }),
        supabase.from('products').select('*').order('created_at', { ascending: false }),
        supabase.from('product_prices').select('*'),
      ]);

      if (vendorsRes.error) throw vendorsRes.error;
      if (productsRes.error) throw productsRes.error;
      if (pricesRes.error) throw pricesRes.error;

      const mappedVendors: Vendor[] = (vendorsRes.data ?? []).map(mapVendorRow);

      const pricesByProduct = new Map<
        string,
        { vendorId: string; price: number; packCount: number; updatedAt: string }[]
      >();

      for (const row of pricesRes.data ?? []) {
        const list = pricesByProduct.get(row.product_id) ?? [];
        list.push({
          vendorId: row.vendor_id,
          price: Number(row.price),
          packCount: row.pack_count !== null && row.pack_count !== undefined ? Number(row.pack_count) : 1,
          updatedAt: row.updated_at,
        });
        pricesByProduct.set(row.product_id, list);
      }

      const mappedProducts: Product[] = (productsRes.data ?? []).map((row) => ({
        id: row.id,
        barcodes: Array.isArray(row.barcodes) ? row.barcodes : [],
        name: row.name,
        unitSize: row.unit_size !== null && row.unit_size !== undefined ? Number(row.unit_size) : null,
        unit: row.unit ?? null,
        details: row.details ?? '',
        prices: pricesByProduct.get(row.id) ?? [],
      }));

      setVendors(mappedVendors);
      setProducts(mappedProducts);
    } catch (error) {
      console.error('Failed to load data from Supabase:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const getVendorById = (vendorId: string): Vendor | undefined =>
    vendors.find((v) => v.id === vendorId);

  const findOrCreateVendor = async (input: NewVendorInput): Promise<Vendor> => {
    await assertAuthenticated();
    const cleanName = input.name.trim();
    const existing = vendors.find(
      (v) => v.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) return existing;

    const vendorId = buildVendorId(cleanName, new Set(vendors.map((v) => v.id)));
    let uploadedLogoUrl: string | null = null;
    let finalLogoUrl: string | null = null;

    if (input.logoFile) {
      uploadedLogoUrl = await uploadVendorLogo(vendorId, input.logoFile);
      finalLogoUrl = uploadedLogoUrl;
    } else if (input.logoUrl !== undefined) {
      finalLogoUrl = resolveLogoUrlInput(input.logoUrl);
    }

    const { data, error } = await supabase
      .from('vendors')
      .insert({
        id: vendorId,
        name: cleanName,
        category: input.category ?? 'general_store',
        description: input.description?.trim() ?? '',
        location: input.location?.trim() ?? '',
        logo_url: finalLogoUrl,
      })
      .select()
      .single();

    if (error) {
      if (uploadedLogoUrl) {
        void deleteVendorLogoByUrl(uploadedLogoUrl);
      }

      // Handle race condition if vendor name already exists in DB (UNIQUE constraint)
      const { data: fallback } = await supabase
        .from('vendors')
        .select('*')
        .ilike('name', cleanName)
        .maybeSingle();

      if (fallback) {
        const mapped = mapVendorRow(fallback);
        setVendors((prev) =>
          prev.some((v) => v.id === mapped.id) ? prev : [...prev, mapped]
        );
        return mapped;
      }
      throw error;
    }

    const created = mapVendorRow(data);

    setVendors((prev) => [...prev, created]);
    return created;
  };

  const addVendor = async (input: NewVendorInput): Promise<Vendor> => {
    return findOrCreateVendor(input);
  };

  const updateVendor = async (vendorId: string, input: NewVendorInput) => {
    await assertAuthenticated();
    const existing = getVendorById(vendorId);
    const previousLogoUrl = existing?.logoUrl ?? null;

    let uploadedLogoUrl: string | null = null;
    let nextLogoUrl: string | null = previousLogoUrl;

    if (input.logoFile) {
      uploadedLogoUrl = await uploadVendorLogo(vendorId, input.logoFile);
      nextLogoUrl = uploadedLogoUrl;
    } else if (input.logoUrl !== undefined) {
      nextLogoUrl = resolveLogoUrlInput(input.logoUrl);
    }

    const cleanUpdates = {
      name: input.name.trim(),
      category: input.category ?? existing?.category ?? 'general_store',
      description: input.description?.trim() ?? '',
      location: input.location?.trim() ?? '',
    };

    const { error } = await supabase
      .from('vendors')
      .update({
        ...cleanUpdates,
        logo_url: nextLogoUrl,
      })
      .eq('id', vendorId);

    if (error) {
      if (uploadedLogoUrl) {
        void deleteVendorLogoByUrl(uploadedLogoUrl);
      }
      throw error;
    }

    if (previousLogoUrl && previousLogoUrl !== nextLogoUrl) {
      void deleteVendorLogoByUrl(previousLogoUrl);
    }

    setVendors((prev) =>
      prev.map((vendor) =>
        vendor.id === vendorId
          ? { ...vendor, ...cleanUpdates, logoUrl: nextLogoUrl }
          : vendor
      )
    );
  };

  const deleteVendor = async (vendorId: string) => {
    await assertAuthenticated();
    if (!canDeleteVendor) {
      throw new Error('Only Owner, Developer, or Admin accounts can delete stores.');
    }
    const existingLogoUrl = getVendorById(vendorId)?.logoUrl ?? null;

    const { error: pricesError } = await supabase
      .from('product_prices')
      .delete()
      .eq('vendor_id', vendorId);
    if (pricesError) throw pricesError;

    const { error: vendorError } = await supabase
      .from('vendors')
      .delete()
      .eq('id', vendorId);
    if (vendorError) throw vendorError;

    void deleteVendorLogoByUrl(existingLogoUrl);

    setVendors((prev) => prev.filter((vendor) => vendor.id !== vendorId));
    setProducts((prev) =>
      prev.map((product) => ({
        ...product,
        prices: product.prices.filter((entry) => entry.vendorId !== vendorId),
      }))
    );
  };

  const findProductByBarcode = (rawBarcode: string): Product | null => {
    const normalized = rawBarcode.trim().toUpperCase();
    return (
      products.find((product) =>
        product.barcodes.some((code) => code.toUpperCase() === normalized)
      ) ?? null
    );
  };

  const addProduct = async (input: NewProductInput): Promise<Product> => {
    await assertAuthenticated();
    const normalizedBarcode = input.barcode.trim().toUpperCase();
    const today = new Date().toISOString().split('T')[0];
    const vendor = await findOrCreateVendor({
      name: input.vendorName,
      category: input.vendorCategory,
      location: input.vendorLocation,
    });

    const productId = `prod_${Date.now()}`;
    const cleanName = input.name.trim();
    const cleanDetails = input.details.trim() || 'No description provided.';
    const cleanUnitSize = input.unitSize ?? null;
    const cleanUnit = input.unit?.trim() || null;
    const cleanPackCount = Math.max(1, Math.floor(input.packCount ?? 1));

    const { error: productError } = await supabase.from('products').insert({
      id: productId,
      barcodes: [normalizedBarcode],
      name: cleanName,
      unit_size: cleanUnitSize,
      unit: cleanUnit,
      details: cleanDetails,
    });
    if (productError) throw productError;

    const { error: priceError } = await supabase.from('product_prices').insert({
      product_id: productId,
      vendor_id: vendor.id,
      price: input.price,
      pack_count: cleanPackCount,
      updated_at: today,
    });
    if (priceError) throw priceError;

    const newProduct: Product = {
      id: productId,
      barcodes: [normalizedBarcode],
      name: cleanName,
      unitSize: cleanUnitSize,
      unit: cleanUnit,
      details: cleanDetails,
      prices: [
        {
          vendorId: vendor.id,
          price: input.price,
          packCount: cleanPackCount,
          updatedAt: today,
        },
      ],
    };

    setProducts((prev) => [newProduct, ...prev]);
    return newProduct;
  };

  const updateProduct = async (productId: string, input: UpdateProductInput) => {
    await assertAuthenticated();
    const existing = products.find((p) => p.id === productId);
    if (!existing) return;

    const cleanName = input.name.trim();
    const cleanDetails = input.details.trim() || 'No description provided.';
    const trimmedBarcode = input.barcode?.trim().toUpperCase();

    const updatedBarcodes = trimmedBarcode
      ? [
        trimmedBarcode,
        ...existing.barcodes.filter(
          (code) => code.toUpperCase() !== trimmedBarcode && !code.startsWith('MANUAL-')
        ),
      ]
      : existing.barcodes;

    const cleanUnitSize = input.unitSize !== undefined ? input.unitSize : existing.unitSize ?? null;
    const cleanUnit = input.unit !== undefined ? (input.unit?.trim() || null) : existing.unit ?? null;

    const { error } = await supabase
      .from('products')
      .update({
        name: cleanName,
        barcodes: updatedBarcodes,
        unit_size: cleanUnitSize,
        unit: cleanUnit,
        details: cleanDetails,
      })
      .eq('id', productId);

    if (error) throw error;

    setProducts((prev) =>
      prev.map((product) =>
        product.id === productId
          ? {
            ...product,
            name: cleanName,
            barcodes: updatedBarcodes,
            unitSize: cleanUnitSize,
            unit: cleanUnit,
            details: cleanDetails,
          }
          : product
      )
    );

    if (
      input.vendorName?.trim() &&
      input.price !== undefined &&
      !Number.isNaN(input.price)
    ) {
      await upsertVendorPrice(
        productId,
        {
          name: input.vendorName,
          category: input.vendorCategory,
          location: input.vendorLocation,
        },
        input.price,
        input.packCount
      );
    }
  };

  const deleteProduct = async (productId: string) => {
    await assertAuthenticated();
    if (!canDeleteProduct) {
      throw new Error('Only Owner, Developer, or Admin accounts can delete products.');
    }
    const { error: pricesError } = await supabase
      .from('product_prices')
      .delete()
      .eq('product_id', productId);
    if (pricesError) throw pricesError;

    const { error: productError } = await supabase
      .from('products')
      .delete()
      .eq('id', productId);
    if (productError) throw productError;

    setProducts((prev) => prev.filter((product) => product.id !== productId));
  };

  const upsertVendorPrice = async (
    productId: string,
    vendorInput: NewVendorInput,
    price: number,
    packCount = 1
  ) => {
    await assertAuthenticated();
    const today = new Date().toISOString().split('T')[0];
    const cleanPackCount = Math.max(1, Math.floor(packCount));
    const vendor = await findOrCreateVendor(vendorInput);

    const { data: existingRow, error: lookupError } = await supabase
      .from('product_prices')
      .select('id')
      .eq('product_id', productId)
      .eq('vendor_id', vendor.id)
      .eq('pack_count', cleanPackCount)
      .maybeSingle();

    if (lookupError) throw lookupError;

    if (existingRow) {
      const { error } = await supabase
        .from('product_prices')
        .update({ price, updated_at: today })
        .eq('id', existingRow.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('product_prices').insert({
        product_id: productId,
        vendor_id: vendor.id,
        price,
        pack_count: cleanPackCount,
        updated_at: today,
      });
      if (error) throw error;
    }

    setProducts((prev) =>
      prev.map((product) => {
        if (product.id !== productId) return product;

        const existingIndex = product.prices.findIndex(
          (entry) =>
            entry.vendorId === vendor.id && (entry.packCount ?? 1) === cleanPackCount
        );

        const updatedPrices = [...product.prices];
        if (existingIndex >= 0) {
          updatedPrices[existingIndex] = {
            vendorId: vendor.id,
            price,
            packCount: cleanPackCount,
            updatedAt: today,
          };
        } else {
          updatedPrices.push({
            vendorId: vendor.id,
            price,
            packCount: cleanPackCount,
            updatedAt: today,
          });
        }

        return { ...product, prices: updatedPrices };
      })
    );
  };

  return (
    <ProductsContext.Provider
      value={{
        products,
        vendors,
        isLoading,
        refreshData,
        getVendorById,
        findOrCreateVendor,
        addVendor,
        updateVendor,
        deleteVendor,
        findProductByBarcode,
        addProduct,
        updateProduct,
        deleteProduct,
        upsertVendorPrice,
      }}
    >
      {children}
    </ProductsContext.Provider>
  );
}

export function useProducts() {
  const context = useContext(ProductsContext);
  if (!context) {
    throw new Error('useProducts must be used within a ProductsProvider');
  }
  return context;
}
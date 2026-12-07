import { Store } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeleteVendorDialog } from '@/components/stores/delete-vendor-dialog';
import { StoresFilterBar } from '@/components/stores/stores-filter-bar';
import { StoresHeader } from '@/components/stores/stores-header';
import { VendorCard } from '@/components/stores/vendor-card';
import { VendorFormDialog } from '@/components/stores/vendor-form-dialog';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/auth-context';
import { useProducts } from '@/context/products-context';
import { Vendor, VendorCategory } from '@/data/mock-vendors';
import { countProductsByVendor, filterAndSortVendors } from '@/lib/vendor-helpers';

export default function StoresScreen() {
  const { isAuthenticated, canEdit, canDeleteVendor, requireAuth } = useAuth();
  const { vendors, products, deleteVendor } = useProducts();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<VendorCategory | 'all'>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vendorToDelete, setVendorToDelete] = useState<Vendor | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      // If useProducts() exposes an async reload method, await it here (e.g., await refreshProducts())
      await new Promise((resolve) => setTimeout(resolve, 400));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const productCountByVendor = useMemo(
    () => countProductsByVendor(products),
    [products]
  );

  const filteredVendors = useMemo(
    () => filterAndSortVendors(vendors, searchQuery, selectedCategory),
    [vendors, searchQuery, selectedCategory]
  );

  const handleOpenAdd = () => {
    setEditingVendor(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (vendor: Vendor) => {
    setEditingVendor(vendor);
    setIsFormOpen(true);
  };

  const handleConfirmDelete = () => {
    if (!canDeleteVendor || !vendorToDelete) return;
    deleteVendor(vendorToDelete.id);
    setVendorToDelete(null);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <StoresHeader
        totalStoresCount={vendors.length}
        canEdit={canEdit}
        onPressAddStore={() => requireAuth(handleOpenAdd, 'add new stores')}
      />

      <StoresFilterBar
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        totalVendorsCount={vendors.length}
      />

      {/* Stores List */}
      <FlatList
        data={filteredVendors}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-3 p-4 pb-8"
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        }
        renderItem={({ item }) => (
          <VendorCard
            vendor={item}
            productCount={productCountByVendor[item.id] ?? 0}
            readOnly={!canEdit}
            canDelete={canDeleteVendor}
            onEdit={handleOpenEdit}
            onDelete={(vendor) => {
              if (canDeleteVendor) setVendorToDelete(vendor);
            }}
          />
        )}
        ListEmptyComponent={
          <View className="items-center justify-center gap-2 py-16">
            <Store size={36} color="#71717a" />
            <Text className="text-base font-semibold text-foreground">No stores found</Text>
            <Text className="text-center text-xs text-muted-foreground">
              {canEdit
                ? 'Try clearing your search filter or add a new store.'
                : isAuthenticated
                  ? 'Try clearing your search filter. Approval is required to add stores.'
                  : 'Try clearing your search filter or sign in to add a new store.'}
            </Text>
          </View>
        }
      />

      <VendorFormDialog
        open={canEdit && isFormOpen}
        editingVendor={editingVendor}
        onClose={() => setIsFormOpen(false)}
      />

      <DeleteVendorDialog
        vendor={canDeleteVendor ? vendorToDelete : null}
        productCount={vendorToDelete ? (productCountByVendor[vendorToDelete.id] ?? 0) : 0}
        onCancel={() => setVendorToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </SafeAreaView>
  );
}

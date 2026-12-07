import { Search, X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { UserStatusCounts, UserStatusFilter } from '@/lib/user-helpers';

export type UsersFilterBarProps = {
  searchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  statusFilter: UserStatusFilter;
  onSelectStatusFilter: (filter: UserStatusFilter) => void;
  counts: UserStatusCounts;
};

export function UsersFilterBar({
  searchQuery,
  onChangeSearchQuery,
  statusFilter,
  onSelectStatusFilter,
  counts,
}: UsersFilterBarProps) {
  const filters: { key: UserStatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'approved', label: 'Approved', count: counts.approved },
    { key: 'banned', label: 'Banned', count: counts.banned },
  ];

  return (
    <View className="gap-2.5 border-b border-border px-4 py-3">
      <View className="relative justify-center">
        <View className="absolute left-3 z-10">
          <Search size={16} color="#71717a" />
        </View>
        <Input
          className="pl-9 pr-9"
          placeholder="Search name, email, role, or note..."
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
        />
        {searchQuery.length > 0 && (
          <Pressable
            onPress={() => onChangeSearchQuery('')}
            className="absolute right-3 z-10 p-1"
          >
            <X size={16} color="#71717a" />
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-1.5">
          {filters.map((f) => {
            const active = statusFilter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => onSelectStatusFilter(f.key)}
                className={`rounded-full border px-3 py-1 ${
                  active
                    ? 'border-primary bg-primary'
                    : 'border-border bg-secondary'
                }`}
              >
                <Text
                  className={`text-xs ${
                    active
                      ? 'font-semibold text-primary-foreground'
                      : 'text-secondary-foreground'
                  }`}
                >
                  {f.label} ({f.count})
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

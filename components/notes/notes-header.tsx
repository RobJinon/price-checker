import * as Haptics from 'expo-haptics';
import {
  ArrowUpDown,
  Check,
  LayoutGrid,
  List,
  Menu,
  RefreshCw,
} from 'lucide-react-native';
import { ActivityIndicator, Pressable, View } from 'react-native';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { NoteLayoutMode, NoteSortOption } from '@/data/notes-types';

const SORT_OPTIONS: { value: NoteSortOption; label: string }[] = [
  { value: 'default', label: 'Default order' },
  { value: 'modified', label: 'Date modified' },
  { value: 'created', label: 'Date created' },
];

type NotesHeaderProps = {
  eyebrow: string;
  title: string;
  pendingInvitesCount: number;
  layout: NoteLayoutMode;
  sortBy: NoteSortOption;
  canSyncCloud: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  pendingOpsCount: number;
  onOpenDrawer: () => void;
  onManualSync: () => void;
  onToggleLayout: () => void;
  onSelectSort: (sort: NoteSortOption) => void;
};

export function NotesHeader({
  eyebrow,
  title,
  pendingInvitesCount,
  layout,
  sortBy,
  canSyncCloud,
  isOnline,
  isSyncing,
  pendingOpsCount,
  onOpenDrawer,
  onManualSync,
  onToggleLayout,
  onSelectSort,
}: NotesHeaderProps) {
  const { colors } = useAppTheme();

  const showSyncAttentionDot = (!isOnline || pendingOpsCount > 0) && !isSyncing;

  return (
    <View className="flex-row items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
      <View className="flex-1 flex-row items-center gap-2.5 pr-1">
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onOpenDrawer();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Open Lists and Notes menu"
          className="relative h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 active:opacity-75"
        >
          <Menu size={20} color={colors.brandText} />
          {pendingInvitesCount > 0 ? (
            <View className="absolute -right-1 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1">
              <Text className="text-[10px] font-bold leading-none text-white">
                {pendingInvitesCount > 99 ? '99+' : String(pendingInvitesCount)}
              </Text>
            </View>
          ) : null}
        </Pressable>

        <View className="flex-1">
          <Text
            className="text-[10px] font-bold uppercase tracking-widest text-brand-text"
            numberOfLines={1}
          >
            {eyebrow}
          </Text>
          <Text
            className="mt-0.5 text-lg font-extrabold tracking-tight text-foreground"
            numberOfLines={1}
          >
            {title}
          </Text>
        </View>
      </View>

      <View className="shrink-0 flex-row items-center gap-1.5">
        {/* Manual Sync Button */}
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onManualSync();
          }}
          disabled={isSyncing}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={canSyncCloud ? 'Sync lists and notes now' : 'Cloud sync status'}
          className="relative h-9 w-9 items-center justify-center rounded-xl bg-secondary active:opacity-75"
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color={colors.brandText} />
          ) : (
            <RefreshCw
              size={17}
              color={canSyncCloud && isOnline ? colors.foreground : colors.mutedForeground}
            />
          )}
          {showSyncAttentionDot ? (
            <View
              className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${
                canSyncCloud ? 'bg-amber-500' : 'bg-muted-foreground'
              }`}
            />
          ) : null}
        </Pressable>

        {/* Grid / List Layout Toggle */}
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onToggleLayout();
          }}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={
            layout === 'grid' ? 'Switch to single-column list view' : 'Switch to masonry grid view'
          }
          className="h-9 w-9 items-center justify-center rounded-xl bg-secondary active:opacity-75"
        >
          {layout === 'grid' ? (
            <List size={18} color={colors.foreground} />
          ) : (
            <LayoutGrid size={18} color={colors.foreground} />
          )}
        </Pressable>

        {/* Sort Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Pressable
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Sort lists and notes"
              className="h-9 w-9 items-center justify-center rounded-xl bg-secondary active:opacity-75"
            >
              <ArrowUpDown size={17} color={colors.foreground} />
            </Pressable>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>
              <Text className="text-xs text-muted-foreground">Sort by</Text>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {SORT_OPTIONS.map((option) => {
              const selected = sortBy === option.value;
              return (
                <DropdownMenuItem
                  key={option.value}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onSelectSort(option.value);
                  }}
                  className="flex-row items-center justify-between"
                >
                  <Text className={selected ? 'text-sm text-brand-text' : 'text-sm text-foreground'}>
                    {option.label}
                  </Text>
                  {selected ? <Check size={15} color={colors.brandText} /> : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    </View>
  );
}

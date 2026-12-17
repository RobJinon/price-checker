import * as Haptics from 'expo-haptics';
import { ChevronRight, Lock, Search, Trash2, Users, X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { NoteLabel, NotesNavView } from '@/data/notes-types';

type NotesFilterBarProps = {
  navView: NotesNavView;
  searchQuery: string;
  quickLabelId: string;
  labels: NoteLabel[];
  hasSharedNotes: boolean;
  trashedCount: number;
  canSyncCloud: boolean;
  pendingInvitesCount: number;
  onChangeSearch: (query: string) => void;
  onSelectQuickLabel: (id: string) => void;
  onOpenAuthPrompt: () => void;
  onOpenPendingInvites: () => void;
  onEmptyTrash: () => void;
};

export function NotesFilterBar({
  navView,
  searchQuery,
  quickLabelId,
  labels,
  hasSharedNotes,
  trashedCount,
  canSyncCloud,
  pendingInvitesCount,
  onChangeSearch,
  onSelectQuickLabel,
  onOpenAuthPrompt,
  onOpenPendingInvites,
  onEmptyTrash,
}: NotesFilterBarProps) {
  const { colors } = useAppTheme();

  return (
    <View>
      {/* Local-Only Account Notice */}
      {!canSyncCloud ? (
        <View className="flex-row items-center justify-between gap-2 border-b border-border/70 bg-amber-500/10 px-4 py-2">
          <View className="flex-1 flex-row items-center gap-2">
            <Lock size={14} color="#f59e0b" />
            <Text className="flex-1 text-xs text-foreground" numberOfLines={1}>
              Local-only • Approved account needed to sync
            </Text>
          </View>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              onOpenAuthPrompt();
            }}
            hitSlop={8}
            className="shrink-0 active:opacity-70"
          >
            <Text className="text-xs text-brand-text">Unlock</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Pending Invites Banner */}
      {pendingInvitesCount > 0 && navView !== 'invites' ? (
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onOpenPendingInvites();
          }}
          className="flex-row items-center justify-between gap-2 border-b border-border/70 bg-primary/10 px-4 py-2.5 active:opacity-80"
        >
          <View className="flex-1 flex-row items-center gap-2">
            <View className="h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1">
              <Text className="text-[11px] font-bold leading-none text-white">
                {pendingInvitesCount}
              </Text>
            </View>
            <Text className="flex-1 text-xs text-foreground" numberOfLines={1}>
              {pendingInvitesCount === 1
                ? '1 pending collaboration invite'
                : `${pendingInvitesCount} pending collaboration invites`}
            </Text>
          </View>
          <View className="flex-row items-center gap-0.5">
            <Text className="text-xs text-brand-text">Review</Text>
            <ChevronRight size={14} color={colors.brandText} />
          </View>
        </Pressable>
      ) : null}

      {/* Trash 30-Day Retention Banner */}
      {navView === 'trash' ? (
        <View className="flex-row items-center justify-between gap-2 border-b border-border/70 bg-destructive/10 px-4 py-2.5">
          <View className="flex-1 flex-row items-center gap-2">
            <Trash2 size={14} color="#ef4444" />
            <Text className="flex-1 text-xs text-foreground">
              Notes in Trash are automatically deleted after 30 days.
            </Text>
          </View>
          {trashedCount > 0 ? (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onEmptyTrash();
              }}
              hitSlop={8}
              className="shrink-0 rounded-lg bg-destructive/15 px-2.5 py-1 active:opacity-75"
            >
              <Text className="text-xs text-destructive">Empty Trash</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Search Bar & Quick Label Chips (Hidden on Pending Invites inbox) */}
      {navView !== 'invites' ? (
        <View className="gap-2.5 border-b border-border/60 px-4 py-2.5">
          <View className="relative justify-center">
            <View className="pointer-events-none absolute left-3 z-10">
              <Search size={16} color={colors.mutedForeground} />
            </View>
            <Input
              value={searchQuery}
              onChangeText={onChangeSearch}
              placeholder="Search lists, items, labels, people..."
              returnKeyType="search"
              className="h-10 rounded-xl bg-card pl-9 pr-9 text-sm"
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => onChangeSearch('')}
                hitSlop={8}
                accessibilityLabel="Clear search"
                className="absolute right-2.5 z-10 h-6 w-6 items-center justify-center rounded-full active:opacity-70"
              >
                <X size={15} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>

          {navView === 'all' && (labels.length > 0 || hasSharedNotes) ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row items-center gap-1.5"
            >
              <FilterChip
                label="All"
                selected={quickLabelId === 'all'}
                onPress={() => onSelectQuickLabel('all')}
              />
              {hasSharedNotes ? (
                <FilterChip
                  label="Shared"
                  selected={quickLabelId === 'shared'}
                  showUsersIcon
                  onPress={() => onSelectQuickLabel('shared')}
                />
              ) : null}
              {labels.map((label) => (
                <FilterChip
                  key={label.id}
                  label={label.name}
                  selected={quickLabelId === label.id}
                  onPress={() => onSelectQuickLabel(label.id)}
                />
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function FilterChip({
  label,
  selected,
  showUsersIcon,
  onPress,
}: {
  label: string;
  selected: boolean;
  showUsersIcon?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      className={`flex-row items-center gap-1 rounded-full border px-3 py-1.5 active:opacity-75 ${
        selected ? 'border-primary bg-primary' : 'border-border bg-card'
      }`}
    >
      {showUsersIcon ? (
        <Users
          size={12}
          color={selected ? colors.primaryForeground : colors.mutedForeground}
        />
      ) : null}
      <Text
        className={`text-xs ${selected ? 'text-primary-foreground' : 'text-foreground'}`}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

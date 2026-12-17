import { Archive, ClipboardList, Search, Trash2, Users } from 'lucide-react-native';
import { useCallback, useMemo, useRef } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import type { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { NoteCard } from '@/components/notes/note-card';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import {
  NoteItem,
  NoteLabel,
  NoteLayoutMode,
  NotesNavView,
} from '@/data/notes-types';
import { distributeMasonryColumns, splitPinnedNotes } from '@/lib/notes-helpers';

type NotesMasonryListProps = {
  notes: NoteItem[];
  labels: NoteLabel[];
  layout: NoteLayoutMode;
  navView: NotesNavView;
  searchQuery: string;
  canSyncCloud: boolean;
  isSyncing: boolean;
  selectedNoteId?: string | null;
  onRefresh: () => void;
  onOpenNote: (note: NoteItem) => void;
  onLongPressNote?: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onToggleCheckItem: (noteId: string, itemId: string) => void;
  onRequestDeleteOrLeave: (note: NoteItem) => void;
  onRestoreNote: (note: NoteItem) => void;
};

export function NotesMasonryList({
  notes,
  labels,
  layout,
  navView,
  searchQuery,
  canSyncCloud,
  isSyncing,
  selectedNoteId = null,
  onRefresh,
  onOpenNote,
  onLongPressNote,
  onTogglePin,
  onToggleCheckItem,
  onRequestDeleteOrLeave,
  onRestoreNote,
}: NotesMasonryListProps) {
  const { colors } = useAppTheme();
  const activeSwipeRef = useRef<SwipeableMethods | null>(null);

  const labelsById = useMemo(
    () => new Map(labels.map((label) => [label.id, label])),
    [labels]
  );

  const handleSwipeOpen = useCallback((methods: SwipeableMethods | null) => {
    if (activeSwipeRef.current && activeSwipeRef.current !== methods) {
      activeSwipeRef.current.close();
    }
    activeSwipeRef.current = methods;
  }, []);

  const showPinnedSections = navView !== 'archive' && navView !== 'trash';
  const { pinned, others } = useMemo(
    () => (showPinnedSections ? splitPinnedNotes(notes) : { pinned: [], others: notes }),
    [notes, showPinnedSections]
  );

  const renderGroup = (items: NoteItem[]) => {
    if (layout === 'list') {
      return (
        <View className="gap-2.5">
          {items.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              labelsById={labelsById}
              layout="list"
              canSyncCloud={canSyncCloud}
              isSelected={selectedNoteId === note.id}
              onPress={onOpenNote}
              onLongPress={onLongPressNote}
              onTogglePin={onTogglePin}
              onToggleCheckItem={onToggleCheckItem}
              onRequestDeleteOrLeave={onRequestDeleteOrLeave}
              onRestore={onRestoreNote}
              onSwipeOpen={handleSwipeOpen}
            />
          ))}
        </View>
      );
    }

    const { left, right } = distributeMasonryColumns(items);
    return (
      <View className="flex-row items-start gap-2.5">
        <View className="flex-1 gap-2.5">
          {left.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              labelsById={labelsById}
              layout="grid"
              canSyncCloud={canSyncCloud}
              isSelected={selectedNoteId === note.id}
              onPress={onOpenNote}
              onLongPress={onLongPressNote}
              onTogglePin={onTogglePin}
              onToggleCheckItem={onToggleCheckItem}
              onRequestDeleteOrLeave={onRequestDeleteOrLeave}
              onRestore={onRestoreNote}
            />
          ))}
        </View>
        <View className="flex-1 gap-2.5">
          {right.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              labelsById={labelsById}
              layout="grid"
              canSyncCloud={canSyncCloud}
              isSelected={selectedNoteId === note.id}
              onPress={onOpenNote}
              onLongPress={onLongPressNote}
              onTogglePin={onTogglePin}
              onToggleCheckItem={onToggleCheckItem}
              onRequestDeleteOrLeave={onRequestDeleteOrLeave}
              onRestore={onRestoreNote}
            />
          ))}
        </View>
      </View>
    );
  };

  const renderEmptyState = () => {
    const hasSearch = searchQuery.trim().length > 0;
    const IconComponent = hasSearch
      ? Search
      : navView === 'trash'
        ? Trash2
        : navView === 'archive'
          ? Archive
          : navView === 'shared'
            ? Users
            : ClipboardList;

    const heading = hasSearch
      ? 'No matching lists or notes'
      : navView === 'trash'
        ? 'Trash is empty'
        : navView === 'archive'
          ? 'No archived notes'
          : navView === 'shared'
            ? 'No shared lists yet'
            : 'No lists or notes yet';

    const subtitle = hasSearch
      ? 'Try a different keyword or clear your active filter.'
      : navView === 'trash'
        ? 'Deleted notes stay recoverable here for 30 days.'
        : navView === 'archive'
          ? 'Archive completed lists to keep your main feed clean.'
          : navView === 'shared'
            ? 'Add collaborators by email or join via an invite link or QR.'
            : 'Tap the + button below to start a grocery list, recipe, parts list, or quick note.';

    return (
      <View className="flex-1 items-center justify-center px-8 py-20">
        <View className="mb-3 h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
          <IconComponent size={26} color={colors.brandText} />
        </View>
        <Text className="text-center text-base text-foreground">{heading}</Text>
        <Text className="mt-1.5 text-center text-xs leading-5 text-muted-foreground">
          {subtitle}
        </Text>
      </View>
    );
  };

  return (
    <ScrollView
      className="flex-1"
      contentContainerClassName={notes.length === 0 ? 'flex-grow' : 'px-4 pb-28 pt-3 gap-4'}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        canSyncCloud ? (
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      {notes.length === 0 ? (
        renderEmptyState()
      ) : (
        <>
          {pinned.length > 0 ? (
            <View className="gap-2">
              <Text className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Pinned
              </Text>
              {renderGroup(pinned)}
            </View>
          ) : null}

          {others.length > 0 ? (
            <View className="gap-2">
              {pinned.length > 0 ? (
                <Text className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Others
                </Text>
              ) : null}
              {renderGroup(others)}
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

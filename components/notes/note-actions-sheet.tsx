import { Portal } from '@rn-primitives/portal';
import * as Haptics from 'expo-haptics';
import {
  Archive,
  ArchiveRestore,
  Check,
  LogOut,
  Pin,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import {
  NOTE_COLOR_PRESETS,
  resolveNoteColorSurface,
} from '@/constants/note-colors';
import { useAppTheme } from '@/context/theme-context';
import { NoteColorId, NoteItem, NoteLabel } from '@/data/notes-types';
import {
  canEditNote,
  getTrashDaysRemaining,
  isNoteOwner,
} from '@/lib/notes-helpers';

type NoteActionsSheetProps = {
  note: NoteItem | null;
  labels: NoteLabel[];
  canSyncCloud: boolean;
  onClose: () => void;
  onSelectColor: (noteId: string, color: NoteColorId) => void;
  onToggleLabel: (noteId: string, labelId: string) => void;
  onOpenLabelManager: (focusCreate?: boolean) => void;
  onTogglePin: (note: NoteItem) => void;
  onOpenCollaborators: (note: NoteItem) => void;
  onOpenShareCopy: (note: NoteItem) => void;
  onToggleArchive: (note: NoteItem) => void;
  onRestore: (note: NoteItem) => void;
  onRequestDeleteOrLeave: (note: NoteItem) => void;
};

type NoteActionsSheetSessionProps = Omit<NoteActionsSheetProps, 'note'> & {
  note: NoteItem;
};

export function NoteActionsSheet(props: NoteActionsSheetProps) {
  if (!props.note) return null;
  return <NoteActionsSheetSession key={props.note.id} {...props} note={props.note} />;
}

function NoteActionsSheetSession({
  note,
  labels,
  canSyncCloud,
  onClose,
  onSelectColor,
  onToggleLabel,
  onOpenLabelManager,
  onTogglePin,
  onOpenCollaborators,
  onOpenShareCopy,
  onToggleArchive,
  onRestore,
  onRequestDeleteOrLeave,
}: NoteActionsSheetSessionProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors, preferences } = useAppTheme();

  const dragY = useSharedValue(0);
  const dismissedRef = useRef(false);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
    };
  }, []);

  // Android hardware back button closes sheet cleanly
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const swipeDownGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY([8, 999])
        .failOffsetX([-20, 20])
        .onUpdate((e) => {
          if (dismissedRef.current) return;
          dragY.value = e.translationY > 0 ? e.translationY : 0;
        })
        .onEnd((e) => {
          if (dismissedRef.current) return;
          if (e.translationY > 75 || e.velocityY > 550) {
            dismissedRef.current = true;
            void Haptics.selectionAsync();
            dragY.value = withTiming(420, { duration: 150 });
            dismissTimerRef.current = setTimeout(() => {
              dismissTimerRef.current = null;
              onCloseRef.current();
            }, 150);
            return;
          }
          dragY.value = withSpring(0, { damping: 20, stiffness: 280 });
        })
        .onFinalize(() => {
          if (!dismissedRef.current) {
            dragY.value = withSpring(0, { damping: 20, stiffness: 280 });
          }
        }),
    [dragY]
  );

  const dragAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }],
  }));

  const surface = resolveNoteColorSurface(note.color, {
    isDark,
    surfaceStyle: preferences.surfaceStyle,
    cardColor: colors.card,
    borderColor: colors.border,
  });

  const owner = isNoteOwner(note);
  const editable = canEditNote(note);
  const isTrashed = note.status === 'trashed';
  const isArchived = note.status === 'archived';
  const collabCount = canSyncCloud ? note.collaborators.length + (owner ? 0 : 1) : 0;
  const activeColorName =
    NOTE_COLOR_PRESETS.find((preset) => preset.id === note.color)?.name ?? 'Default';

  const subtitleParts: string[] = [];
  if (isTrashed) {
    subtitleParts.push(`In Trash • Deletes in ${getTrashDaysRemaining(note.trashedAt)}d`);
  } else {
    if (isArchived) subtitleParts.push('Archived');
    if (!owner) {
      subtitleParts.push(
        `Shared by ${note.ownerName}${note.myRole === 'viewer' ? ' (View only)' : ''}`
      );
    } else if (note.mode === 'checklist') {
      const count = note.checklist.filter((item) => item.text.trim().length > 0).length;
      subtitleParts.push(`Checklist • ${count} item${count === 1 ? '' : 's'}`);
    } else {
      subtitleParts.push('Note');
    }
  }

  return (
    <Portal name="notes-action-sheet">
      <View style={StyleSheet.absoluteFill} className="justify-end">
        {/* Dimmed Backdrop */}
        <Animated.View
          entering={FadeIn.duration(160)}
          style={StyleSheet.absoluteFill}
          className="bg-black/50"
        >
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close note actions"
            className="flex-1"
          />
        </Animated.View>

        {/* Bottom Sheet */}
        <Animated.View
          entering={SlideInDown.duration(220)}
          style={{ maxHeight: '84%' }}
          className="w-full"
        >
          <Animated.View
            style={[
              dragAnimatedStyle,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
            className="w-full overflow-hidden rounded-t-3xl border-t shadow-2xl"
          >
            {/* Swipe-Down Handle + Note Context Header */}
            <GestureDetector gesture={swipeDownGesture}>
              <View>
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss actions sheet"
                  className="items-center pb-1.5 pt-2.5"
                >
                  <View
                    style={{ backgroundColor: colors.border }}
                    className="h-1 w-10 rounded-full"
                  />
                </Pressable>

                <View
                  style={{ borderBottomColor: colors.border }}
                  className="flex-row items-center justify-between gap-2.5 border-b px-4 pb-3 pt-1"
                >
                  <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
                    <View
                      style={{
                        backgroundColor: surface.bg,
                        borderColor: surface.border,
                      }}
                      className="h-4 w-4 shrink-0 rounded-full border-2"
                    />
                    <View className="min-w-0 flex-1">
                      <Text
                        className="text-sm font-bold text-foreground"
                        numberOfLines={1}
                      >
                        {note.title.trim() || 'Untitled'}
                      </Text>
                      <Text
                        className="text-xs text-muted-foreground"
                        numberOfLines={1}
                      >
                        {subtitleParts.join(' • ')}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={onClose}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    className="h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary active:opacity-75"
                  >
                    <X size={16} color={colors.mutedForeground} />
                  </Pressable>
                </View>
              </View>
            </GestureDetector>

            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Inline Color Swatches (Active / Archived Notes) */}
              {!isTrashed ? (
                <View
                  style={{ borderBottomColor: colors.border }}
                  className="border-b px-4 py-3"
                >
                  <View className="mb-2 flex-row items-center justify-between">
                    <Text className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Color
                    </Text>
                    <Text className="text-[11px] text-muted-foreground">
                      {editable ? activeColorName : 'Owner / editor only'}
                    </Text>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="flex-row items-center gap-2.5 pr-2"
                  >
                    {NOTE_COLOR_PRESETS.map((preset) => {
                      const presetSurface = resolveNoteColorSurface(preset.id, {
                        isDark,
                        surfaceStyle: preferences.surfaceStyle,
                        cardColor: colors.card,
                        borderColor: colors.border,
                      });
                      const isSelected = note.color === preset.id;

                      return (
                        <Pressable
                          key={preset.id}
                          disabled={!editable}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            onSelectColor(note.id, preset.id);
                          }}
                          hitSlop={4}
                          accessibilityRole="button"
                          accessibilityLabel={`${preset.name} color`}
                          accessibilityState={{ selected: isSelected, disabled: !editable }}
                          className={`items-center justify-center ${
                            editable ? 'active:opacity-75' : 'opacity-45'
                          }`}
                        >
                          <View
                            style={{
                              backgroundColor: presetSurface.bg,
                              borderColor: isSelected ? colors.primary : presetSurface.border,
                            }}
                            className="h-8 w-8 items-center justify-center rounded-full border-2"
                          >
                            {isSelected ? (
                              <Check
                                size={15}
                                color={colors.foreground}
                                strokeWidth={2.8}
                              />
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              {/* Inline Personal Labels Strip (Active / Archived Notes) */}
              {!isTrashed ? (
                <View
                  style={{ borderBottomColor: colors.border }}
                  className="border-b px-4 py-3"
                >
                  <View className="mb-2 flex-row items-center justify-between">
                    <Text className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Labels
                    </Text>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        onClose();
                        onOpenLabelManager(false);
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Manage labels"
                      className="flex-row items-center gap-1 active:opacity-75"
                    >
                      <Plus size={12} color={colors.brandText} />
                      <Text className="text-xs text-brand-text">Manage</Text>
                    </Pressable>
                  </View>

                  {labels.length === 0 ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        onClose();
                        onOpenLabelManager(true);
                      }}
                      className="self-start flex-row items-center gap-1.5 rounded-full border border-dashed border-border bg-secondary/50 px-3 py-1.5 active:opacity-75"
                    >
                      <Plus size={12} color={colors.brandText} />
                      <Text className="text-xs text-brand-text">Create label</Text>
                    </Pressable>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerClassName="flex-row items-center gap-1.5 pr-2"
                    >
                      {labels.map((label) => {
                        const selected = note.labelIds.includes(label.id);
                        return (
                          <Pressable
                            key={label.id}
                            onPress={() => {
                              void Haptics.selectionAsync();
                              onToggleLabel(note.id, label.id);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`Toggle label ${label.name}`}
                            accessibilityState={{ selected }}
                            className={`flex-row items-center gap-1 rounded-full border px-3 py-1.5 active:opacity-75 ${
                              selected
                                ? 'border-primary bg-primary/15'
                                : 'border-border bg-secondary/60'
                            }`}
                          >
                            {selected ? (
                              <Check size={12} color={colors.brandText} strokeWidth={2.5} />
                            ) : null}
                            <Text
                              className={`text-xs ${
                                selected ? 'text-brand-text' : 'text-foreground'
                              }`}
                            >
                              {label.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              ) : null}

              {/* Quick Actions */}
              {isTrashed ? (
                <View className="gap-1 p-2.5">
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onRestore(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Restore note"
                    className="flex-row items-center gap-3 rounded-xl bg-primary/15 px-3.5 py-3 active:opacity-80"
                  >
                    <RotateCcw size={18} color={colors.brandText} />
                    <Text className="text-sm text-brand-text">Restore note</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onRequestDeleteOrLeave(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Delete forever"
                    className="flex-row items-center gap-3 rounded-xl px-3.5 py-3 active:bg-destructive/10"
                  >
                    <Trash2 size={18} color="#ef4444" />
                    <Text className="text-sm text-destructive">Delete forever</Text>
                  </Pressable>
                </View>
              ) : (
                <View className="gap-0.5 p-2.5">
                  {/* Pin / Unpin */}
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onTogglePin(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={note.isPinned ? 'Unpin note' : 'Pin note'}
                    className="flex-row items-center justify-between rounded-xl px-3.5 py-3 active:bg-secondary/70"
                  >
                    <View className="flex-row items-center gap-3">
                      <Pin
                        size={18}
                        color={note.isPinned ? colors.brandText : colors.mutedForeground}
                        fill={note.isPinned ? colors.brandText : 'transparent'}
                      />
                      <Text className="text-sm text-foreground">
                        {note.isPinned ? 'Unpin note' : 'Pin note'}
                      </Text>
                    </View>
                    {note.isPinned ? (
                      <Text className="text-xs text-brand-text">Pinned</Text>
                    ) : null}
                  </Pressable>

                  {/* Collaborators */}
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onOpenCollaborators(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Collaborators"
                    className="flex-row items-center justify-between rounded-xl px-3.5 py-3 active:bg-secondary/70"
                  >
                    <View className="flex-row items-center gap-3">
                      <UserPlus size={18} color={colors.mutedForeground} />
                      <Text className="text-sm text-foreground">Collaborators</Text>
                    </View>
                    {collabCount > 0 ? (
                      <View className="rounded-full bg-primary/15 px-2 py-0.5">
                        <Text className="text-xs text-brand-text">{collabCount}</Text>
                      </View>
                    ) : null}
                  </Pressable>

                  {/* Share a copy */}
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onOpenShareCopy(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Share a copy"
                    className="flex-row items-center gap-3 rounded-xl px-3.5 py-3 active:bg-secondary/70"
                  >
                    <Share2 size={18} color={colors.mutedForeground} />
                    <Text className="text-sm text-foreground">Share a copy</Text>
                  </Pressable>

                  {/* Archive / Unarchive */}
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onToggleArchive(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={isArchived ? 'Unarchive' : 'Archive'}
                    className="flex-row items-center gap-3 rounded-xl px-3.5 py-3 active:bg-secondary/70"
                  >
                    {isArchived ? (
                      <ArchiveRestore size={18} color={colors.brandText} />
                    ) : (
                      <Archive size={18} color={colors.mutedForeground} />
                    )}
                    <Text className="text-sm text-foreground">
                      {isArchived ? 'Unarchive' : 'Archive'}
                    </Text>
                  </Pressable>

                  <Separator className="my-1.5" />

                  {/* Move to Trash (Owner) / Leave Shared Note (Collaborator) */}
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onRequestDeleteOrLeave(note);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={owner ? 'Move to Trash' : 'Leave shared note'}
                    className="flex-row items-center gap-3 rounded-xl px-3.5 py-3 active:bg-destructive/10"
                  >
                    {owner ? (
                      <Trash2 size={18} color="#ef4444" />
                    ) : (
                      <LogOut size={18} color="#ef4444" />
                    )}
                    <Text className="text-sm text-destructive">
                      {owner ? 'Move to Trash' : 'Leave shared note'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
    </Portal>
  );
}

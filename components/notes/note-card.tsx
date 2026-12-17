import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import {
  Check,
  Eye,
  LogOut,
  Pin,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import { type MutableRefObject, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { resolveNoteColorSurface } from '@/constants/note-colors';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import {
  NoteItem,
  NoteLabel,
  NoteLayoutMode,
  RichTextSize,
} from '@/data/notes-types';
import {
  canEditNote,
  getAcceptedCollaborators,
  getAvatarColorForKey,
  getCollaboratorInitials,
  getTrashDaysRemaining,
  isNoteCollaborative,
  isNoteOwner,
  partitionChecklist,
} from '@/lib/notes-helpers';

const RICH_SIZE_CLASS: Record<RichTextSize, string> = {
  sm: 'text-[11px] leading-4',
  md: 'text-xs leading-[18px]',
  lg: 'text-sm leading-5',
  xl: 'text-base leading-6',
};

type NoteCardProps = {
  note: NoteItem;
  labelsById: Map<string, NoteLabel>;
  layout: NoteLayoutMode;
  canSyncCloud: boolean;
  isSelected?: boolean;
  isDragging?: boolean;
  suppressPressRef?: MutableRefObject<boolean>;
  onPress: (note: NoteItem) => void;
  onLongPress?: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onToggleCheckItem: (noteId: string, itemId: string) => void;
  onRequestDeleteOrLeave: (note: NoteItem) => void;
  onRestore: (note: NoteItem) => void;
  onSwipeOpen?: (methods: SwipeableMethods | null) => void;
};

export function NoteCard({
  note,
  labelsById,
  layout,
  canSyncCloud,
  isSelected = false,
  isDragging = false,
  suppressPressRef,
  onPress,
  onLongPress,
  onTogglePin,
  onToggleCheckItem,
  onRequestDeleteOrLeave,
  onRestore,
  onSwipeOpen,
}: NoteCardProps) {
  const { isDark, colors, preferences } = useAppTheme();
  const swipeableRef = useRef<SwipeableMethods | null>(null);

  const surface = resolveNoteColorSurface(note.color, {
    isDark,
    surfaceStyle: preferences.surfaceStyle,
    cardColor: colors.card,
    borderColor: colors.border,
  });

  const owner = isNoteOwner(note);
  const editable = canEditNote(note);
  const collaborative = isNoteCollaborative(note);
  const isTrashed = note.status === 'trashed';
  const acceptedCollabs = getAcceptedCollaborators(note.collaborators);
  const pendingCollabsCount = note.collaborators.filter(
    (c) => c.inviteStatus === 'pending'
  ).length;

  const { unchecked, checked } = partitionChecklist(note.checklist);
  const maxVisibleChecklist = layout === 'grid' ? 5 : 4;
  const visibleUnchecked = unchecked.slice(0, maxVisibleChecklist);
  const overflowUncheckedCount = Math.max(0, unchecked.length - maxVisibleChecklist);

  const visibleBlocks = note.textDoc.slice(0, layout === 'grid' ? 4 : 3);
  const resolvedLabels = note.labelIds
    .map((id) => labelsById.get(id))
    .filter((l): l is NoteLabel => Boolean(l));

  // Build avatar list (owner if not current user + accepted collaborators)
  const avatarMembers: { key: string; name: string; avatarUrl: string | null }[] = [];
  if (collaborative && canSyncCloud) {
    if (!owner) {
      avatarMembers.push({
        key: note.ownerId ?? note.ownerEmail ?? note.ownerName,
        name: note.ownerName,
        avatarUrl: note.ownerAvatarUrl,
      });
    }
    for (const c of acceptedCollabs) {
      avatarMembers.push({
        key: c.userId,
        name: c.displayName || c.email,
        avatarUrl: c.avatarUrl,
      });
    }
  }

  const isHighlighted = isSelected || isDragging;

  const cardBody = (
    <Pressable
      onPress={() => {
        if (suppressPressRef?.current) return;
        onPress(note);
      }}
      onLongPress={
        onLongPress
          ? () => {
              swipeableRef.current?.close();
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onLongPress(note);
            }
          : undefined
      }
      delayLongPress={320}
      style={{
        backgroundColor: surface.bg,
        borderColor: isHighlighted ? colors.primary : surface.border,
      }}
      className="relative overflow-hidden rounded-2xl border p-3.5 active:opacity-90"
    >
      {isHighlighted ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderWidth: 2,
              borderColor: colors.primary,
              borderRadius: 15,
            },
          ]}
        />
      ) : null}
      {/* Top Row: Title + Pin */}
      <View className="flex-row items-start justify-between gap-2">
        <Text
          className="flex-1 text-sm font-bold leading-snug text-foreground"
          numberOfLines={2}
        >
          {note.title.trim() || 'Untitled'}
        </Text>

        {!isTrashed ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              void Haptics.selectionAsync();
              onTogglePin(note);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={note.isPinned ? 'Unpin note' : 'Pin note'}
            className="h-7 w-7 items-center justify-center rounded-lg active:opacity-70"
          >
            <Pin
              size={14}
              color={note.isPinned ? colors.brandText : colors.mutedForeground}
              fill={note.isPinned ? colors.brandText : 'transparent'}
            />
          </Pressable>
        ) : null}
      </View>

      {/* Shared Owner / View-Only Context Badges */}
      {!owner || note.myRole === 'viewer' ? (
        <View className="mt-1.5 flex-row flex-wrap items-center gap-1.5">
          {!owner ? (
            <View className="rounded-md bg-background/60 px-1.5 py-0.5">
              <Text className="text-[10px] text-muted-foreground" numberOfLines={1}>
                Shared by {note.ownerName}
              </Text>
            </View>
          ) : null}
          {note.myRole === 'viewer' ? (
            <View className="flex-row items-center gap-1 rounded-md bg-background/60 px-1.5 py-0.5">
              <Eye size={10} color={colors.mutedForeground} />
              <Text className="text-[10px] text-muted-foreground">View only</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Note Content Body */}
      <View className="mt-2">
        {note.mode === 'checklist' ? (
          <View className="gap-1.5">
            {visibleUnchecked.length === 0 && checked.length === 0 ? (
              <Text className="text-xs italic text-muted-foreground">Empty checklist</Text>
            ) : null}

            {visibleUnchecked.map((item) => (
              <View
                key={item.id}
                style={{ paddingLeft: (item.indent ?? 0) === 1 ? 16 : 0 }}
                className="flex-row items-start gap-2"
              >
                <Pressable
                  disabled={!editable}
                  onPress={(e) => {
                    e.stopPropagation();
                    void Haptics.selectionAsync();
                    onToggleCheckItem(note.id, item.id);
                  }}
                  hitSlop={6}
                  style={{ borderColor: colors.mutedForeground }}
                  className="mt-0.5 h-4 w-4 shrink-0 items-center justify-center rounded border"
                />
                <Text
                  className="flex-1 text-xs leading-4 text-foreground"
                  numberOfLines={2}
                >
                  {item.text || 'Untitled item'}
                </Text>
              </View>
            ))}

            {overflowUncheckedCount > 0 ? (
              <Text className="text-[11px] text-muted-foreground">
                +{overflowUncheckedCount} more item{overflowUncheckedCount === 1 ? '' : 's'}
              </Text>
            ) : null}

            {checked.length > 0 ? (
              <View className="mt-0.5 flex-row items-center gap-1.5">
                <Check size={11} color={colors.mutedForeground} />
                <Text className="text-[11px] text-muted-foreground">
                  {checked.length} checked item{checked.length === 1 ? '' : 's'}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View className="gap-0.5">
            {visibleBlocks.length === 0 || !note.plainText.trim() ? (
              <Text className="text-xs italic text-muted-foreground">Empty note</Text>
            ) : (
              visibleBlocks.map((block) => (
                <Text
                  key={block.id}
                  className={`${RICH_SIZE_CLASS[block.size]} text-foreground`}
                  numberOfLines={layout === 'grid' ? 3 : 2}
                >
                  {block.spans.map((span, idx) => (
                    <Text
                      key={idx}
                      className={`${RICH_SIZE_CLASS[block.size]} text-foreground ${
                        span.bold ? 'font-bold' : ''
                      } ${span.italic ? 'italic' : ''}`}
                    >
                      {span.text}
                    </Text>
                  ))}
                </Text>
              ))
            )}
          </View>
        )}
      </View>

      {/* Footer: Labels + Collaborator Avatars */}
      {resolvedLabels.length > 0 || avatarMembers.length > 0 || pendingCollabsCount > 0 ? (
        <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
          <View className="flex-1 flex-row flex-wrap items-center gap-1">
            {resolvedLabels.slice(0, 3).map((label) => (
              <View
                key={label.id}
                style={{ borderColor: surface.border }}
                className="rounded-full border bg-background/50 px-2 py-0.5"
              >
                <Text className="text-[10px] text-foreground" numberOfLines={1}>
                  {label.name}
                </Text>
              </View>
            ))}
            {resolvedLabels.length > 3 ? (
              <Text className="text-[10px] text-muted-foreground">
                +{resolvedLabels.length - 3}
              </Text>
            ) : null}
          </View>

          {avatarMembers.length > 0 || pendingCollabsCount > 0 ? (
            <View className="flex-row items-center">
              {avatarMembers.slice(0, 3).map((member, index) => (
                <View
                  key={member.key}
                  style={{
                    backgroundColor: getAvatarColorForKey(member.key),
                    borderColor: surface.bg,
                    marginLeft: index === 0 ? 0 : -6,
                  }}
                  className="h-6 w-6 items-center justify-center overflow-hidden rounded-full border-2"
                >
                  {member.avatarUrl ? (
                    <Image
                      source={{ uri: member.avatarUrl }}
                      style={{ width: 20, height: 20 }}
                      contentFit="cover"
                    />
                  ) : (
                    <Text className="text-[9px] font-bold text-white">
                      {getCollaboratorInitials(member.name)}
                    </Text>
                  )}
                </View>
              ))}
              {pendingCollabsCount > 0 && owner ? (
                <View className="ml-1 rounded-full bg-amber-500/20 px-1.5 py-0.5">
                  <Text className="text-[9px] text-amber-600 dark:text-amber-400">
                    {pendingCollabsCount} pending
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Trash Countdown + Quick Restore / Delete Forever Row */}
      {isTrashed ? (
        layout === 'grid' ? (
          <View
            style={{ borderColor: surface.border }}
            className="mt-3 gap-2 border-t pt-2.5"
          >
            <Text className="text-[11px] text-destructive" numberOfLines={1}>
              Deletes in {getTrashDaysRemaining(note.trashedAt)}d
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void Haptics.selectionAsync();
                  onRestore(note);
                }}
                hitSlop={4}
                className="flex-1 flex-row items-center justify-center gap-1 rounded-lg bg-primary/15 px-1.5 py-1.5 active:opacity-75"
              >
                <RotateCcw size={11} color={colors.brandText} />
                <Text
                  className="text-[11px] text-brand-text"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Restore
                </Text>
              </Pressable>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void Haptics.selectionAsync();
                  onRequestDeleteOrLeave(note);
                }}
                hitSlop={4}
                className="flex-1 flex-row items-center justify-center gap-1 rounded-lg bg-destructive/15 px-1.5 py-1.5 active:opacity-75"
              >
                <Trash2 size={11} color="#ef4444" />
                <Text
                  className="text-[11px] text-destructive"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Delete
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={{ borderColor: surface.border }}
            className="mt-3 flex-row items-center justify-between gap-2 border-t pt-2.5"
          >
            <Text className="text-[11px] text-destructive">
              Deletes in {getTrashDaysRemaining(note.trashedAt)}d
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void Haptics.selectionAsync();
                  onRestore(note);
                }}
                hitSlop={6}
                className="flex-row items-center gap-1 rounded-lg bg-primary/15 px-2.5 py-1.5 active:opacity-75"
              >
                <RotateCcw size={12} color={colors.brandText} />
                <Text className="text-[11px] text-brand-text">Restore</Text>
              </Pressable>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void Haptics.selectionAsync();
                  onRequestDeleteOrLeave(note);
                }}
                hitSlop={6}
                className="flex-row items-center gap-1 rounded-lg bg-destructive/15 px-2.5 py-1.5 active:opacity-75"
              >
                <Trash2 size={12} color="#ef4444" />
                <Text className="text-[11px] text-destructive">Delete</Text>
              </Pressable>
            </View>
          </View>
        )
      ) : null}
    </Pressable>
  );

  // List view gets horizontal swipe-left Delete / Leave control
  if (layout === 'list' && !isTrashed) {
    return (
      <ReanimatedSwipeable
        ref={swipeableRef}
        enabled={!isDragging}
        friction={2}
        rightThreshold={40}
        overshootRight={false}
        onSwipeableWillOpen={() => onSwipeOpen?.(swipeableRef.current)}
        renderRightActions={() => (
          <View className="ml-2 justify-center">
            <Pressable
              onPress={() => {
                swipeableRef.current?.close();
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onRequestDeleteOrLeave(note);
              }}
              accessibilityRole="button"
              accessibilityLabel={owner ? 'Move note to Trash' : 'Leave shared note'}
              className="h-full w-20 items-center justify-center gap-1 rounded-2xl bg-destructive px-2 active:opacity-85"
            >
              {owner ? (
                <Trash2 size={18} color="#ffffff" />
              ) : (
                <LogOut size={18} color="#ffffff" />
              )}
              <Text className="text-xs text-white">{owner ? 'Delete' : 'Leave'}</Text>
            </Pressable>
          </View>
        )}
      >
        {cardBody}
      </ReanimatedSwipeable>
    );
  }

  return cardBody;
}

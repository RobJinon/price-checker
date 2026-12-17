import * as Haptics from 'expo-haptics';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Menu,
  Plus,
  X,
} from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { ChecklistItem } from '@/data/notes-types';
import {
  deleteCheckedChecklistItems,
  generateUuid,
  partitionChecklist,
  reorderUncheckedChecklistItems,
  toggleChecklistItem,
  uncheckAllChecklistItems,
} from '@/lib/notes-helpers';

const ESTIMATED_ROW_HEIGHT = 44;

type NoteChecklistEditorProps = {
  items: ChecklistItem[];
  editable: boolean;
  onChangeItems: (items: ChecklistItem[]) => void;
  onDragStateChange?: (isDragging: boolean) => void;
};

export function NoteChecklistEditor({
  items,
  editable,
  onChangeItems,
  onDragStateChange,
}: NoteChecklistEditorProps) {
  const { colors } = useAppTheme();
  const [checkedCollapsed, setCheckedCollapsed] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragTranslateY, setDragTranslateY] = useState(0);

  const inputRefs = useRef<Map<string, TextInput>>(new Map());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const dragAnchorIndexRef = useRef<number>(-1);
  const dragCurrentIndexRef = useRef<number>(-1);

  const { unchecked, checked } = partitionChecklist(items);

  const focusItemInput = useCallback((itemId: string) => {
    setTimeout(() => {
      inputRefs.current.get(itemId)?.focus();
    }, 45);
  }, []);

  const handleToggleItem = useCallback(
    (itemId: string) => {
      if (!editable) return;
      void Haptics.selectionAsync();
      onChangeItems(toggleChecklistItem(itemsRef.current, itemId));
    },
    [editable, onChangeItems]
  );

  const handleChangeText = useCallback(
    (itemId: string, text: string) => {
      if (!editable) return;
      const nowIso = new Date().toISOString();
      onChangeItems(
        itemsRef.current.map((item) =>
          item.id === itemId ? { ...item, text, updatedAt: nowIso } : item
        )
      );
    },
    [editable, onChangeItems]
  );

  const handleDeleteItem = useCallback(
    (itemId: string) => {
      if (!editable) return;
      void Haptics.selectionAsync();
      onChangeItems(itemsRef.current.filter((item) => item.id !== itemId));
    },
    [editable, onChangeItems]
  );

  const handleInsertAfter = useCallback(
    (afterItemId: string) => {
      if (!editable) return;
      const nowIso = new Date().toISOString();
      const newItem: ChecklistItem = {
        id: generateUuid(),
        text: '',
        checked: false,
        indent: 0,
        updatedAt: nowIso,
      };
      const next = [...itemsRef.current];
      const idx = next.findIndex((i) => i.id === afterItemId);
      if (idx >= 0) next.splice(idx + 1, 0, newItem);
      else next.push(newItem);
      onChangeItems(next);
      focusItemInput(newItem.id);
    },
    [editable, focusItemInput, onChangeItems]
  );

  const handleAddItemAtBottom = useCallback(() => {
    if (!editable) return;
    const nowIso = new Date().toISOString();
    const newItem: ChecklistItem = {
      id: generateUuid(),
      text: '',
      checked: false,
      indent: 0,
      updatedAt: nowIso,
    };
    const next = [...itemsRef.current];
    const firstCheckedIdx = next.findIndex((i) => i.checked);
    if (firstCheckedIdx === -1) next.push(newItem);
    else next.splice(firstCheckedIdx, 0, newItem);
    onChangeItems(next);
    focusItemInput(newItem.id);
  }, [editable, focusItemInput, onChangeItems]);

  const handleBackspaceOnEmpty = useCallback(
    (itemId: string, uncheckedIdx: number) => {
      if (!editable) return;
      const currentUnchecked = partitionChecklist(itemsRef.current).unchecked;
      if (currentUnchecked.length <= 1) return;
      const prevItem = currentUnchecked[Math.max(0, uncheckedIdx - 1)];
      onChangeItems(itemsRef.current.filter((i) => i.id !== itemId));
      if (prevItem && prevItem.id !== itemId) {
        focusItemInput(prevItem.id);
      }
    },
    [editable, focusItemInput, onChangeItems]
  );

  const buildDragGesture = useCallback(
    (itemId: string, startIndex: number) =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(editable)
        .activeOffsetY([-6, 6])
        .onBegin(() => {
          dragAnchorIndexRef.current = startIndex;
          dragCurrentIndexRef.current = startIndex;
          setDraggingId(itemId);
          setDragTranslateY(0);
          onDragStateChange?.(true);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        })
        .onUpdate((event) => {
          const currentUnchecked = partitionChecklist(itemsRef.current).unchecked;
          const anchor = dragAnchorIndexRef.current;
          const currentIdx = dragCurrentIndexRef.current;
          if (anchor < 0 || currentIdx < 0) return;

          const desiredIdx = Math.max(
            0,
            Math.min(
              currentUnchecked.length - 1,
              anchor + Math.round(event.translationY / ESTIMATED_ROW_HEIGHT)
            )
          );

          if (desiredIdx !== currentIdx) {
            const reordered = reorderUncheckedChecklistItems(
              itemsRef.current,
              currentIdx,
              desiredIdx
            );
            itemsRef.current = reordered;
            dragCurrentIndexRef.current = desiredIdx;
            onChangeItems(reordered);
            void Haptics.selectionAsync();
          }

          const residualY = event.translationY - (dragCurrentIndexRef.current - anchor) * ESTIMATED_ROW_HEIGHT;
          setDragTranslateY(residualY);
        })
        .onFinalize(() => {
          dragAnchorIndexRef.current = -1;
          dragCurrentIndexRef.current = -1;
          setDraggingId(null);
          setDragTranslateY(0);
          onDragStateChange?.(false);
        }),
    [editable, onChangeItems, onDragStateChange]
  );

  return (
    <View className="gap-1.5 pb-6">
      {/* Unchecked Items */}
      {unchecked.map((item, idx) => {
        const isDragging = draggingId === item.id;
        return (
          <View
            key={item.id}
            style={
              isDragging
                ? {
                    transform: [{ translateY: dragTranslateY }, { scale: 1.015 }],
                    zIndex: 20,
                    backgroundColor: colors.card,
                    borderColor: colors.primary,
                  }
                : undefined
            }
            className={`flex-row items-center gap-2 rounded-xl px-1 py-1 ${
              isDragging ? 'border shadow-md' : ''
            }`}
          >
            {/* 3-Horizontal-Lines Drag-to-Reorder Handle */}
            {editable ? (
              <GestureDetector gesture={buildDragGesture(item.id, idx)}>
                <View
                  accessibilityLabel="Drag to reorder item"
                  className="h-8 w-7 shrink-0 items-center justify-center rounded-lg"
                >
                  <Menu size={16} color={colors.mutedForeground} />
                </View>
              </GestureDetector>
            ) : null}

            {/* Unchecked Checkbox */}
            <Pressable
              disabled={!editable}
              onPress={() => handleToggleItem(item.id)}
              hitSlop={6}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: false }}
              style={{ borderColor: colors.mutedForeground }}
              className="h-5 w-5 shrink-0 items-center justify-center rounded border-2 active:opacity-75"
            />

            {/* Editable Item Text */}
            <TextInput
              ref={(node) => {
                if (node) inputRefs.current.set(item.id, node);
                else inputRefs.current.delete(item.id);
              }}
              value={item.text}
              editable={editable}
              onChangeText={(text) => handleChangeText(item.id, text)}
              onSubmitEditing={() => handleInsertAfter(item.id)}
              submitBehavior="submit"
              returnKeyType="next"
              onKeyPress={({ nativeEvent }) => {
                if (nativeEvent.key === 'Backspace' && item.text === '') {
                  handleBackspaceOnEmpty(item.id, idx);
                }
              }}
              placeholder="List item"
              placeholderTextColor={colors.mutedForeground}
              style={{ color: colors.foreground }}
              className="min-h-[34px] flex-1 py-1 text-[15px]"
            />

            {editable ? (
              <Pressable
                onPress={() => handleDeleteItem(item.id)}
                hitSlop={8}
                accessibilityLabel="Delete item"
                className="h-8 w-8 shrink-0 items-center justify-center rounded-lg active:opacity-70"
              >
                <X size={15} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {/* + List Item Row */}
      {editable ? (
        <Pressable
          onPress={handleAddItemAtBottom}
          className="mt-1 flex-row items-center gap-2.5 rounded-xl px-2 py-2 active:opacity-75"
        >
          <Plus size={18} color={colors.mutedForeground} />
          <Text className="text-sm text-muted-foreground">List item</Text>
        </Pressable>
      ) : null}

      {/* Collapsible Checked Items Section */}
      {checked.length > 0 ? (
        <View className="mt-3 gap-2 border-t border-border/70 pt-3">
          <View className="flex-row items-center justify-between gap-2">
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setCheckedCollapsed((prev) => !prev);
              }}
              className="flex-row items-center gap-1.5 active:opacity-75"
            >
              {checkedCollapsed ? (
                <ChevronRight size={16} color={colors.mutedForeground} />
              ) : (
                <ChevronDown size={16} color={colors.mutedForeground} />
              )}
              <Text className="text-xs text-muted-foreground">
                {checked.length} Checked item{checked.length === 1 ? '' : 's'}
              </Text>
            </Pressable>

            {editable ? (
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onChangeItems(uncheckAllChecklistItems(itemsRef.current));
                  }}
                  hitSlop={6}
                  className="active:opacity-70"
                >
                  <Text className="text-xs text-brand-text">Uncheck all</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onChangeItems(deleteCheckedChecklistItems(itemsRef.current));
                  }}
                  hitSlop={6}
                  className="active:opacity-70"
                >
                  <Text className="text-xs text-destructive">Delete checked</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {!checkedCollapsed ? (
            <View className="gap-1.5">
              {checked.map((item) => (
                <View key={item.id} className="flex-row items-center gap-2.5 px-2 py-1 opacity-70">
                  <Pressable
                    disabled={!editable}
                    onPress={() => handleToggleItem(item.id)}
                    hitSlop={6}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: true }}
                    style={{ backgroundColor: colors.primary }}
                    className="h-5 w-5 shrink-0 items-center justify-center rounded active:opacity-80"
                  >
                    <Check size={13} color={colors.primaryForeground} strokeWidth={3} />
                  </Pressable>
                  <Text className="flex-1 text-sm text-foreground line-through">
                    {item.text || 'Untitled item'}
                  </Text>
                  {editable ? (
                    <Pressable
                      onPress={() => handleDeleteItem(item.id)}
                      hitSlop={8}
                      accessibilityLabel="Delete checked item"
                      className="h-7 w-7 shrink-0 items-center justify-center rounded-lg active:opacity-70"
                    >
                      <X size={14} color={colors.mutedForeground} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

import * as Haptics from 'expo-haptics';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Menu,
  Plus,
  X,
} from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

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

type UncheckedChecklistRowProps = {
  item: ChecklistItem;
  index: number;
  totalUnchecked: number;
  editable: boolean;
  cardBgColor: string;
  primaryColor: string;
  foregroundColor: string;
  mutedForegroundColor: string;
  registerInputRef: (itemId: string, node: TextInput | null) => void;
  onToggle: (itemId: string) => void;
  onChangeText: (itemId: string, text: string) => void;
  onInsertAfter: (itemId: string) => void;
  onBackspaceEmpty: (itemId: string, uncheckedIdx: number) => void;
  onDelete: (itemId: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onDragStateChange?: (isDragging: boolean) => void;
};

function UncheckedChecklistRow({
  item,
  index,
  totalUnchecked,
  editable,
  cardBgColor,
  primaryColor,
  foregroundColor,
  mutedForegroundColor,
  registerInputRef,
  onToggle,
  onChangeText,
  onInsertAfter,
  onBackspaceEmpty,
  onDelete,
  onReorder,
  onDragStateChange,
}: UncheckedChecklistRowProps) {
  const indexRef = useRef(index);
  indexRef.current = index;

  const totalUncheckedRef = useRef(totalUnchecked);
  totalUncheckedRef.current = totalUnchecked;

  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const onDragStateChangeRef = useRef(onDragStateChange);
  onDragStateChangeRef.current = onDragStateChange;

  const dragAnchorIndexRef = useRef(-1);
  const dragCurrentIndexRef = useRef(-1);

  const isDraggingSV = useSharedValue(0);
  const translateYSV = useSharedValue(0);

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(editable)
        .activeOffsetY([-6, 6])
        .onBegin(() => {
          dragAnchorIndexRef.current = indexRef.current;
          dragCurrentIndexRef.current = indexRef.current;
          isDraggingSV.value = 1;
          translateYSV.value = 0;
          onDragStateChangeRef.current?.(true);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        })
        .onUpdate((event) => {
          const anchor = dragAnchorIndexRef.current;
          const currentIdx = dragCurrentIndexRef.current;
          const count = totalUncheckedRef.current;
          if (anchor < 0 || currentIdx < 0 || count <= 1) return;

          const desiredIdx = Math.max(
            0,
            Math.min(count - 1, anchor + Math.round(event.translationY / ESTIMATED_ROW_HEIGHT))
          );

          if (desiredIdx !== currentIdx) {
            onReorderRef.current(currentIdx, desiredIdx);
            dragCurrentIndexRef.current = desiredIdx;
            void Haptics.selectionAsync();
          }

          translateYSV.value =
            event.translationY - (dragCurrentIndexRef.current - anchor) * ESTIMATED_ROW_HEIGHT;
        })
        .onFinalize(() => {
          dragAnchorIndexRef.current = -1;
          dragCurrentIndexRef.current = -1;
          isDraggingSV.value = 0;
          translateYSV.value = withTiming(0, { duration: 120 });
          onDragStateChangeRef.current?.(false);
        }),
    [editable, isDraggingSV, translateYSV]
  );

  // Use pure native styles (no dynamic CSS-variable className toggles) so NativeWind never remounts mid-drag
  const animatedRowStyle = useAnimatedStyle(() => {
    const active = isDraggingSV.value === 1;
    return {
      transform: [{ translateY: translateYSV.value }, { scale: active ? 1.015 : 1 }],
      zIndex: active ? 20 : 0,
      elevation: active ? 6 : 0,
      backgroundColor: active ? cardBgColor : 'transparent',
      borderWidth: active ? 1 : 0,
      borderColor: active ? primaryColor : 'transparent',
      shadowColor: '#000000',
      shadowOpacity: active ? 0.16 : 0,
      shadowRadius: active ? 8 : 0,
      shadowOffset: { width: 0, height: active ? 3 : 0 },
    };
  }, [cardBgColor, primaryColor]);

  return (
    <Animated.View
      style={animatedRowStyle}
      className="flex-row items-center gap-2 rounded-xl px-1 py-1"
    >
      {/* 3-Horizontal-Lines Drag-to-Reorder Handle */}
      {editable ? (
        <GestureDetector gesture={dragGesture}>
          <View
            accessibilityLabel="Drag to reorder item"
            className="h-8 w-7 shrink-0 items-center justify-center rounded-lg"
          >
            <Menu size={16} color={mutedForegroundColor} />
          </View>
        </GestureDetector>
      ) : null}

      {/* Unchecked Checkbox */}
      <Pressable
        disabled={!editable}
        onPress={() => onToggle(item.id)}
        hitSlop={6}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: false }}
        style={{ borderColor: mutedForegroundColor }}
        className="h-5 w-5 shrink-0 items-center justify-center rounded border-2 active:opacity-75"
      />

      {/* Editable Item Text */}
      <TextInput
        ref={(node) => registerInputRef(item.id, node)}
        value={item.text}
        editable={editable}
        onChangeText={(text) => onChangeText(item.id, text)}
        onSubmitEditing={() => onInsertAfter(item.id)}
        submitBehavior="submit"
        returnKeyType="next"
        onKeyPress={({ nativeEvent }) => {
          if (nativeEvent.key === 'Backspace' && item.text === '') {
            onBackspaceEmpty(item.id, indexRef.current);
          }
        }}
        placeholder="List item"
        placeholderTextColor={mutedForegroundColor}
        style={{ color: foregroundColor }}
        className="min-h-[34px] flex-1 py-1 text-[15px]"
      />

      {editable ? (
        <Pressable
          onPress={() => onDelete(item.id)}
          hitSlop={8}
          accessibilityLabel="Delete item"
          className="h-8 w-8 shrink-0 items-center justify-center rounded-lg active:opacity-70"
        >
          <X size={15} color={mutedForegroundColor} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

export function NoteChecklistEditor({
  items,
  editable,
  onChangeItems,
  onDragStateChange,
}: NoteChecklistEditorProps) {
  const { colors } = useAppTheme();
  const [checkedCollapsed, setCheckedCollapsed] = useState(false);

  const inputRefs = useRef<Map<string, TextInput>>(new Map());
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const { unchecked, checked } = partitionChecklist(items);

  const registerInputRef = useCallback((itemId: string, node: TextInput | null) => {
    if (node) inputRefs.current.set(itemId, node);
    else inputRefs.current.delete(itemId);
  }, []);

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

  const handleReorder = useCallback(
    (fromIndex: number, toIndex: number) => {
      const reordered = reorderUncheckedChecklistItems(itemsRef.current, fromIndex, toIndex);
      itemsRef.current = reordered;
      onChangeItems(reordered);
    },
    [onChangeItems]
  );

  return (
    <View className="gap-1.5 pb-6">
      {/* Unchecked Items */}
      {unchecked.map((item, idx) => (
        <UncheckedChecklistRow
          key={item.id}
          item={item}
          index={idx}
          totalUnchecked={unchecked.length}
          editable={editable}
          cardBgColor={colors.card}
          primaryColor={colors.primary}
          foregroundColor={colors.foreground}
          mutedForegroundColor={colors.mutedForeground}
          registerInputRef={registerInputRef}
          onToggle={handleToggleItem}
          onChangeText={handleChangeText}
          onInsertAfter={handleInsertAfter}
          onBackspaceEmpty={handleBackspaceOnEmpty}
          onDelete={handleDeleteItem}
          onReorder={handleReorder}
          onDragStateChange={onDragStateChange}
        />
      ))}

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

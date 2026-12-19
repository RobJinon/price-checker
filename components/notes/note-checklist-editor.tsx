import * as Haptics from 'expo-haptics';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Menu,
  Plus,
  X,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { ChecklistItem } from '@/data/notes-types';
import {
  deleteCheckedChecklistItems,
  deleteChecklistItemSafely,
  generateUuid,
  getChecklistGroupIndices,
  hasChecklistChildren,
  moveChecklistItemOrGroupInUnchecked,
  partitionChecklist,
  setChecklistItemIndent,
  toggleChecklistItem,
  uncheckAllChecklistItems,
} from '@/lib/notes-helpers';

const DEFAULT_ROW_HEIGHT_PX = 46;
const ROW_GAP_PX = 6;
const HORIZONTAL_INDENT_THRESHOLD_PX = 26;
const NESTED_INDENT_PX = 28;
const SWAP_COOLDOWN_MS = 85;

type RowSlot = {
  y: number;
  height: number;
  hidden: boolean;
  indent: 0 | 1;
  childCount: number;
};

type NoteChecklistEditorProps = {
  items: ChecklistItem[];
  editable: boolean;
  onChangeItems: (items: ChecklistItem[]) => void;
  onDragStateChange?: (isDragging: boolean) => void;
  onRowFocus?: (itemId: string, rowY: number, rowHeight: number) => void;
  onRowBlur?: (itemId: string) => void;
};

type UncheckedChecklistRowProps = {
  item: ChecklistItem;
  uncheckedIndex: number;
  slot: RowSlot;
  isAnyDragging: boolean;
  isActiveRow: boolean;
  editable: boolean;
  cardBgColor: string;
  primaryColor: string;
  brandTextColor: string;
  borderColor: string;
  foregroundColor: string;
  mutedForegroundColor: string;
  registerInputRef: (itemId: string, node: TextInput | null) => void;
  onMeasureRowHeight: (itemId: string, height: number) => void;
  onToggle: (itemId: string) => void;
  onChangeText: (itemId: string, text: string) => void;
  onInsertAfter: (itemId: string) => void;
  onBackspaceEmpty: (itemId: string, uncheckedIdx: number) => void;
  onDelete: (itemId: string) => void;
  onFocus: (itemId: string, rowY: number, rowHeight: number) => void;
  onBlur: (itemId: string) => void;
  onHandleTouchDown: () => void;
  onRowDragStart: (itemId: string) => void;
  onRowDragMove: (
    itemId: string,
    dragTopY: number,
    translationX: number,
    indentAnchorX: number
  ) => {
    indentChanged: boolean;
    newTargetY: number | null;
    canNudgeHorizontal: boolean;
  };
  onRowDragEnd: (itemId: string, commit: boolean) => void;
};

const UncheckedChecklistRow = memo(function UncheckedChecklistRow({
  item,
  uncheckedIndex,
  slot,
  isAnyDragging,
  isActiveRow,
  editable,
  cardBgColor,
  primaryColor,
  brandTextColor,
  borderColor,
  foregroundColor,
  mutedForegroundColor,
  registerInputRef,
  onMeasureRowHeight,
  onToggle,
  onChangeText,
  onInsertAfter,
  onBackspaceEmpty,
  onDelete,
  onFocus,
  onBlur,
  onHandleTouchDown,
  onRowDragStart,
  onRowDragMove,
  onRowDragEnd,
}: UncheckedChecklistRowProps) {
  const isChild = slot.indent === 1;

  const indexRef = useRef(uncheckedIndex);
  indexRef.current = uncheckedIndex;

  const itemIdRef = useRef(item.id);
  itemIdRef.current = item.id;

  const slotRef = useRef(slot);
  slotRef.current = slot;

  const isAnyDraggingRef = useRef(isAnyDragging);
  isAnyDraggingRef.current = isAnyDragging;

  const callbacksRef = useRef({
    onChangeText,
    onFocus,
    onBlur,
    onHandleTouchDown,
    onRowDragStart,
    onRowDragMove,
    onRowDragEnd,
  });
  callbacksRef.current = {
    onChangeText,
    onFocus,
    onBlur,
    onHandleTouchDown,
    onRowDragStart,
    onRowDragMove,
    onRowDragEnd,
  };

  // Own text natively inside Android/iOS EditText while typing so controlled prop
  // round-trips never reset the cursor mid-string. Only re-seed on genuine external updates.
  const localTextRef = useRef(item.text);
  const pendingExternalTextRef = useRef<string | null>(null);
  const isFocusedRef = useRef(false);
  const [seededText, setSeededText] = useState(item.text);
  const [externalRev, setExternalRev] = useState(0);

  useEffect(() => {
    if (item.text === localTextRef.current) {
      pendingExternalTextRef.current = null;
      return;
    }
    if (isFocusedRef.current) {
      pendingExternalTextRef.current = item.text;
      return;
    }
    localTextRef.current = item.text;
    pendingExternalTextRef.current = null;
    setSeededText(item.text);
    setExternalRev((rev) => rev + 1);
  }, [item.text]);

  const isTouchLockedRef = useRef(false);
  const isDraggingRef = useRef(false);
  const hasMountedRef = useRef(false);
  const wasActiveRef = useRef(false);
  const dragAnchorTopRef = useRef(slot.y);
  const dragStartYRef = useRef(slot.y);
  const lastDragTopYRef = useRef(slot.y);
  const indentAnchorXRef = useRef(0);

  // posYSV drives real layout `top` so ScrollView focus & keyboard scroll math know every row's true Y.
  // dragYSV stays 0 at rest and provides GPU-smooth translateY only while actively dragging this row.
  const posYSV = useSharedValue(slot.y);
  const dragYSV = useSharedValue(0);
  const dragXSV = useSharedValue(0);
  const indentPxSV = useSharedValue(isChild ? NESTED_INDENT_PX : 0);
  const isDraggingSV = useSharedValue(0);
  const opacitySV = useSharedValue(slot.hidden ? 0 : 1);

  // Sync smooth slot transitions for non-dragged rows (and spring-settle when dropped)
  useEffect(() => {
    indentPxSV.value = withTiming(isChild ? NESTED_INDENT_PX : 0, { duration: 140 });
  }, [indentPxSV, isChild]);

  useEffect(() => {
    opacitySV.value = withTiming(slot.hidden ? 0 : 1, { duration: 110 });
  }, [opacitySV, slot.hidden]);

  useEffect(() => {
    if (isActiveRow) {
      wasActiveRef.current = true;
      return;
    }

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      posYSV.value = slot.y;
      return;
    }

    if (wasActiveRef.current) {
      wasActiveRef.current = false;
      posYSV.value = withSpring(slot.y, { damping: 24, stiffness: 320 });
      return;
    }

    if (isAnyDragging) {
      posYSV.value = withTiming(slot.y, { duration: 150 });
    } else {
      posYSV.value = slot.y;
    }
  }, [isActiveRow, isAnyDragging, posYSV, slot.y]);

  // Failsafe: if this row unmounts while locked/dragging or focused, always release locks
  useEffect(() => {
    return () => {
      if (isFocusedRef.current) {
        isFocusedRef.current = false;
        callbacksRef.current.onBlur(itemIdRef.current);
      }
      if (isTouchLockedRef.current || isDraggingRef.current) {
        isTouchLockedRef.current = false;
        isDraggingRef.current = false;
        callbacksRef.current.onRowDragEnd(itemIdRef.current, false);
      }
    };
  }, []);

  const handleInputRef = useCallback(
    (node: TextInput | null) => {
      registerInputRef(item.id, node);
    },
    [item.id, registerInputRef]
  );

  const handleInputFocus = useCallback(() => {
    isFocusedRef.current = true;
    callbacksRef.current.onFocus(
      itemIdRef.current,
      slotRef.current.y,
      slotRef.current.height
    );
  }, []);

  const handleInputBlur = useCallback(() => {
    isFocusedRef.current = false;
    if (
      pendingExternalTextRef.current !== null &&
      pendingExternalTextRef.current !== localTextRef.current
    ) {
      const nextExternal = pendingExternalTextRef.current;
      pendingExternalTextRef.current = null;
      localTextRef.current = nextExternal;
      setSeededText(nextExternal);
      setExternalRev((rev) => rev + 1);
    }
    callbacksRef.current.onBlur(itemIdRef.current);
  }, []);

  const handleInputChangeText = useCallback((text: string) => {
    localTextRef.current = text;
    pendingExternalTextRef.current = null;
    callbacksRef.current.onChangeText(itemIdRef.current, text);
  }, []);

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(editable)
        .minDistance(2)
        .onBegin(() => {
          isTouchLockedRef.current = true;
          callbacksRef.current.onHandleTouchDown();
        })
        .onStart(() => {
          isDraggingRef.current = true;
          const startY = slotRef.current.y;
          dragAnchorTopRef.current = startY;
          dragStartYRef.current = startY;
          lastDragTopYRef.current = startY;
          indentAnchorXRef.current = 0;

          Keyboard.dismiss();
          isDraggingSV.value = 1;
          posYSV.value = startY;
          dragYSV.value = 0;
          dragXSV.value = 0;

          callbacksRef.current.onRowDragStart(itemIdRef.current);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        })
        .onUpdate((event) => {
          if (!isDraggingRef.current) return;

          const dragTopY = dragStartYRef.current + event.translationY;
          lastDragTopYRef.current = dragTopY;
          dragYSV.value = dragTopY - dragAnchorTopRef.current;

          const result = callbacksRef.current.onRowDragMove(
            itemIdRef.current,
            dragTopY,
            event.translationX,
            indentAnchorXRef.current
          );

          if (result.indentChanged) {
            indentAnchorXRef.current = event.translationX;
            dragXSV.value = 0;
            // If unindenting a middle child moved it down below its siblings,
            // re-anchor dragStartY so it settles smoothly at its new position without jumping back up
            if (result.newTargetY !== null) {
              dragStartYRef.current = result.newTargetY - event.translationY;
              lastDragTopYRef.current = result.newTargetY;
              dragYSV.value = result.newTargetY - dragAnchorTopRef.current;
            }
          } else if (result.canNudgeHorizontal) {
            const dx = event.translationX - indentAnchorXRef.current;
            dragXSV.value = Math.max(-24, Math.min(24, dx * 0.55));
          } else {
            dragXSV.value = 0;
          }
        })
        .onFinalize(() => {
          const didDrag = isDraggingRef.current;
          const wasLocked = isTouchLockedRef.current;
          isTouchLockedRef.current = false;
          isDraggingRef.current = false;
          indentAnchorXRef.current = 0;

          isDraggingSV.value = 0;
          if (didDrag) {
            posYSV.value = lastDragTopYRef.current;
            dragYSV.value = 0;
          } else {
            dragYSV.value = 0;
          }
          dragXSV.value = withSpring(0, { damping: 24, stiffness: 320 });

          if (didDrag || wasLocked) {
            callbacksRef.current.onRowDragEnd(itemIdRef.current, didDrag);
          }
        }),
    [dragXSV, dragYSV, editable, isDraggingSV, posYSV]
  );

  // Pure native styles (no dynamic CSS-variable className toggles) so NativeWind never remounts mid-drag
  const animatedRowStyle = useAnimatedStyle(() => {
    const active = isDraggingSV.value === 1;
    return {
      position: 'absolute',
      left: 0,
      right: 0,
      top: posYSV.value,
      paddingLeft: 4 + indentPxSV.value,
      opacity: opacitySV.value,
      transform: [
        { translateX: dragXSV.value },
        { translateY: dragYSV.value },
        { scale: active ? 1.015 : 1 },
      ],
      zIndex: active ? 30 : 1,
      elevation: active ? 8 : 0,
      backgroundColor: active ? cardBgColor : 'transparent',
      borderWidth: 1,
      borderColor: active ? primaryColor : 'transparent',
      shadowColor: '#000000',
      shadowOpacity: active ? 0.16 : 0,
      shadowRadius: active ? 8 : 0,
      shadowOffset: { width: 0, height: active ? 3 : 0 },
    };
  }, [cardBgColor, primaryColor]);

  return (
    <Animated.View
      pointerEvents={slot.hidden ? 'none' : 'auto'}
      onLayout={(e) => {
        if (slotRef.current.hidden || isAnyDraggingRef.current) return;
        const h = Math.round(e.nativeEvent.layout.height);
        if (h > 0) onMeasureRowHeight(item.id, h);
      }}
      style={animatedRowStyle}
      className="flex-row items-center gap-2 rounded-xl py-1 pr-1"
    >
      {/* Subtle vertical guide rail for nested sub-items */}
      {isChild ? (
        <View
          pointerEvents="none"
          style={{ backgroundColor: borderColor }}
          className="absolute bottom-1.5 left-3.5 top-1.5 w-0.5 rounded-full opacity-80"
        />
      ) : null}

      {/* Generous 3-Horizontal-Lines Drag Handle */}
      {editable ? (
        <GestureDetector gesture={dragGesture}>
          <View
            hitSlop={{ top: 6, bottom: 6, left: 10, right: 6 }}
            accessibilityLabel="Drag right or left to nest, or up and down to reorder"
            className="h-9 w-9 shrink-0 items-center justify-center rounded-lg"
          >
            <Menu size={17} color={mutedForegroundColor} />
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
        key={externalRev}
        ref={handleInputRef}
        defaultValue={seededText}
        editable={editable}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        onChangeText={handleInputChangeText}
        onSubmitEditing={() => onInsertAfter(item.id)}
        submitBehavior="submit"
        returnKeyType="next"
        onKeyPress={({ nativeEvent }) => {
          if (nativeEvent.key === 'Backspace' && localTextRef.current === '') {
            onBackspaceEmpty(item.id, indexRef.current);
          }
        }}
        placeholder={isChild ? 'Sub-item' : 'List item'}
        placeholderTextColor={mutedForegroundColor}
        style={{ color: foregroundColor }}
        className="min-h-[34px] flex-1 py-1 text-[15px]"
      />

      {/* Compact Nested Children Count Badge (switches to "+N nested" while dragging parent) */}
      {slot.childCount > 0 ? (
        <View className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5">
          <Text style={{ color: brandTextColor }} className="text-[10px] leading-3">
            {isActiveRow ? `+${slot.childCount} nested` : `${slot.childCount} sub`}
          </Text>
        </View>
      ) : null}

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
}, (prev, next) => {
  return (
    prev.item.id === next.item.id &&
    prev.item.text === next.item.text &&
    prev.item.checked === next.item.checked &&
    prev.uncheckedIndex === next.uncheckedIndex &&
    prev.slot.y === next.slot.y &&
    prev.slot.height === next.slot.height &&
    prev.slot.hidden === next.slot.hidden &&
    prev.slot.indent === next.slot.indent &&
    prev.slot.childCount === next.slot.childCount &&
    prev.isAnyDragging === next.isAnyDragging &&
    prev.isActiveRow === next.isActiveRow &&
    prev.editable === next.editable &&
    prev.cardBgColor === next.cardBgColor &&
    prev.primaryColor === next.primaryColor &&
    prev.brandTextColor === next.brandTextColor &&
    prev.borderColor === next.borderColor &&
    prev.foregroundColor === next.foregroundColor &&
    prev.mutedForegroundColor === next.mutedForegroundColor &&
    prev.registerInputRef === next.registerInputRef &&
    prev.onMeasureRowHeight === next.onMeasureRowHeight &&
    prev.onToggle === next.onToggle &&
    prev.onChangeText === next.onChangeText &&
    prev.onInsertAfter === next.onInsertAfter &&
    prev.onBackspaceEmpty === next.onBackspaceEmpty &&
    prev.onDelete === next.onDelete &&
    prev.onFocus === next.onFocus &&
    prev.onBlur === next.onBlur &&
    prev.onHandleTouchDown === next.onHandleTouchDown &&
    prev.onRowDragStart === next.onRowDragStart &&
    prev.onRowDragMove === next.onRowDragMove &&
    prev.onRowDragEnd === next.onRowDragEnd
  );
});

export function NoteChecklistEditor({
  items,
  editable,
  onChangeItems,
  onDragStateChange,
  onRowFocus,
  onRowBlur,
}: NoteChecklistEditorProps) {
  const { colors } = useAppTheme();
  const [checkedCollapsed, setCheckedCollapsed] = useState(false);

  // Frozen DOM render order + purely local preview list while dragging
  // (Zero NotesContext / AsyncStorage / Supabase calls & zero Android removeViewAt/addView mid-drag!)
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [frozenUnchecked, setFrozenUnchecked] = useState<ChecklistItem[] | null>(null);
  const [dragPreviewAll, setDragPreviewAll] = useState<ChecklistItem[] | null>(null);
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});
  const [lockedDragHeight, setLockedDragHeight] = useState<number | null>(null);

  const inputRefs = useRef<Map<string, TextInput>>(new Map());
  const rowHeightsRef = useRef<Record<string, number>>({});
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const dragPreviewRef = useRef<ChecklistItem[] | null>(null);
  const dragInitialSnapshotRef = useRef<ChecklistItem[] | null>(null);
  const hiddenChildIdsRef = useRef<Set<string>>(new Set());
  const lastSwapAtRef = useRef(0);

  const effectiveAllItems = dragPreviewAll ?? items;
  const { unchecked: logicalUnchecked, checked } = useMemo(
    () => partitionChecklist(effectiveAllItems),
    [effectiveAllItems]
  );

  // Keep React child order completely frozen while dragging so Android never detaches the dragged View
  const renderedUnchecked = frozenUnchecked ?? logicalUnchecked;

  // Hide a dragged parent's child items visually (via opacity:0, never unmounting!)
  const hiddenChildIdSet = useMemo(() => {
    if (!draggingItemId) return new Set<string>();
    const idx = logicalUnchecked.findIndex((i) => i.id === draggingItemId);
    if (idx < 0) return new Set<string>();
    const groupIndices = getChecklistGroupIndices(logicalUnchecked, idx);
    if (groupIndices.length <= 1) return new Set<string>();
    return new Set(groupIndices.slice(1).map((gi) => logicalUnchecked[gi].id));
  }, [draggingItemId, logicalUnchecked]);

  hiddenChildIdsRef.current = hiddenChildIdSet;

  // Compute exact pixel slots for every logical unchecked item
  const computeSlotsForList = useCallback(
    (
      list: ChecklistItem[],
      hiddenIds: Set<string>,
      heights: Record<string, number>
    ): { slotsById: Record<string, RowSlot>; totalHeight: number } => {
      const slots: Record<string, RowSlot> = {};
      let cursorY = 0;

      list.forEach((item, idx) => {
        const h = heights[item.id] ?? DEFAULT_ROW_HEIGHT_PX;
        const hidden = hiddenIds.has(item.id);
        const childCount = hasChecklistChildren(list, idx)
          ? getChecklistGroupIndices(list, idx).length - 1
          : 0;

        slots[item.id] = {
          y: cursorY,
          height: h,
          hidden,
          indent: (item.indent ?? 0) === 1 ? 1 : 0,
          childCount,
        };

        if (!hidden) {
          cursorY += h + ROW_GAP_PX;
        }
      });

      return {
        slotsById: slots,
        totalHeight: Math.max(0, cursorY - ROW_GAP_PX),
      };
    },
    []
  );

  const { slotsById, totalHeight } = useMemo(
    () => computeSlotsForList(logicalUnchecked, hiddenChildIdSet, measuredHeights),
    [computeSlotsForList, hiddenChildIdSet, logicalUnchecked, measuredHeights]
  );

  const totalHeightRef = useRef(totalHeight);
  totalHeightRef.current = totalHeight;

  const logicalIndexById = useMemo(() => {
    const map = new Map<string, number>();
    logicalUnchecked.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [logicalUnchecked]);

  const registerInputRef = useCallback((itemId: string, node: TextInput | null) => {
    if (node) inputRefs.current.set(itemId, node);
    else inputRefs.current.delete(itemId);
  }, []);

  const handleMeasureRowHeight = useCallback((itemId: string, height: number) => {
    const prev = rowHeightsRef.current[itemId];
    if (prev !== undefined && Math.abs(prev - height) <= 1) return;
    rowHeightsRef.current = { ...rowHeightsRef.current, [itemId]: height };
    setMeasuredHeights(rowHeightsRef.current);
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
      const next = toggleChecklistItem(itemsRef.current, itemId);
      itemsRef.current = next;
      onChangeItems(next);
    },
    [editable, onChangeItems]
  );

  const handleChangeText = useCallback(
    (itemId: string, text: string) => {
      if (!editable) return;
      const nowIso = new Date().toISOString();
      const next = itemsRef.current.map((item) =>
        item.id === itemId ? { ...item, text, updatedAt: nowIso } : item
      );
      itemsRef.current = next;
      onChangeItems(next);
    },
    [editable, onChangeItems]
  );

  const handleDeleteItem = useCallback(
    (itemId: string) => {
      if (!editable) return;
      void Haptics.selectionAsync();
      const next = deleteChecklistItemSafely(itemsRef.current, itemId);
      itemsRef.current = next;
      onChangeItems(next);
    },
    [editable, onChangeItems]
  );

  const handleRowFocus = useCallback(
    (itemId: string, rowY: number, rowHeight: number) => {
      onRowFocus?.(itemId, rowY, rowHeight);
    },
    [onRowFocus]
  );

  const handleRowBlur = useCallback(
    (itemId: string) => {
      onRowBlur?.(itemId);
    },
    [onRowBlur]
  );

  const handleInsertAfter = useCallback(
    (afterItemId: string) => {
      if (!editable) return;
      const current = itemsRef.current;
      const idx = current.findIndex((i) => i.id === afterItemId);
      const afterItem = idx >= 0 ? current[idx] : undefined;

      // Pressing Enter on an empty nested sub-item unindents it cleanly
      if (afterItem && (afterItem.indent ?? 0) === 1 && !afterItem.text.trim()) {
        const { items: nextItems, changed } = setChecklistItemIndent(current, afterItemId, 0);
        if (changed) {
          itemsRef.current = nextItems;
          onChangeItems(nextItems);
          focusItemInput(afterItemId);
          return;
        }
      }

      const nowIso = new Date().toISOString();
      const inheritedIndent: 0 | 1 = (afterItem?.indent ?? 0) === 1 ? 1 : 0;
      const newItem: ChecklistItem = {
        id: generateUuid(),
        text: '',
        checked: false,
        indent: inheritedIndent,
        updatedAt: nowIso,
      };
      const next = [...current];
      if (idx >= 0) next.splice(idx + 1, 0, newItem);
      else next.push(newItem);
      itemsRef.current = next;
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
    itemsRef.current = next;
    onChangeItems(next);
    focusItemInput(newItem.id);
  }, [editable, focusItemInput, onChangeItems]);

  const handleBackspaceOnEmpty = useCallback(
    (itemId: string, uncheckedIdx: number) => {
      if (!editable) return;
      const current = itemsRef.current;
      const target = current.find((i) => i.id === itemId);

      // Backspace on an empty nested sub-item unindents it first before deleting
      if (target && (target.indent ?? 0) === 1) {
        const { items: nextItems, changed } = setChecklistItemIndent(current, itemId, 0);
        if (changed) {
          itemsRef.current = nextItems;
          onChangeItems(nextItems);
          focusItemInput(itemId);
          return;
        }
      }

      const currentUnchecked = partitionChecklist(current).unchecked;
      if (currentUnchecked.length <= 1) return;
      const prevItem = currentUnchecked[Math.max(0, uncheckedIdx - 1)];
      const next = deleteChecklistItemSafely(current, itemId);
      itemsRef.current = next;
      onChangeItems(next);
      if (prevItem && prevItem.id !== itemId) {
        focusItemInput(prevItem.id);
      }
    },
    [editable, focusItemInput, onChangeItems]
  );

  const handleTouchDown = useCallback(() => {
    onDragStateChange?.(true);
  }, [onDragStateChange]);

  const handleRowDragStart = useCallback(
    (itemId: string) => {
      const snapshot = itemsRef.current;
      const initialUnchecked = partitionChecklist(snapshot).unchecked;

      dragInitialSnapshotRef.current = snapshot;
      dragPreviewRef.current = snapshot;
      lastSwapAtRef.current = 0;

      setLockedDragHeight(totalHeightRef.current);
      setFrozenUnchecked(initialUnchecked);
      setDragPreviewAll(snapshot);
      setDraggingItemId(itemId);
      onDragStateChange?.(true);
    },
    [onDragStateChange]
  );

  const handleRowDragMove = useCallback(
    (
      itemId: string,
      dragTopY: number,
      translationX: number,
      indentAnchorX: number
    ): {
      indentChanged: boolean;
      newTargetY: number | null;
      canNudgeHorizontal: boolean;
    } => {
      let currentAll = dragPreviewRef.current ?? itemsRef.current;
      let curUnchecked = partitionChecklist(currentAll).unchecked;
      let idx = curUnchecked.findIndex((i) => i.id === itemId);
      if (idx < 0) {
        return { indentChanged: false, newTargetY: null, canNudgeHorizontal: false };
      }

      const groupIndices = getChecklistGroupIndices(curUnchecked, idx);
      const isParentWithChildren =
        (curUnchecked[idx].indent ?? 0) === 0 && groupIndices.length > 1;
      const canNudgeHorizontal = !isParentWithChildren;

      // 1. Horizontal nesting / unindenting (purely local state while dragging)
      if (canNudgeHorizontal) {
        const stepDx = translationX - indentAnchorX;
        let requestedIndent: 0 | 1 | null = null;
        if (stepDx >= HORIZONTAL_INDENT_THRESHOLD_PX) requestedIndent = 1;
        else if (stepDx <= -HORIZONTAL_INDENT_THRESHOLD_PX) requestedIndent = 0;

        if (requestedIndent !== null) {
          const { items: nextItems, changed } = setChecklistItemIndent(
            currentAll,
            itemId,
            requestedIndent
          );
          if (changed) {
            dragPreviewRef.current = nextItems;
            setDragPreviewAll(nextItems);
            void Haptics.selectionAsync();

            const nextUnchecked = partitionChecklist(nextItems).unchecked;
            const nextIdx = nextUnchecked.findIndex((i) => i.id === itemId);
            const movedDownOnUnindent = requestedIndent === 0 && nextIdx !== idx;
            let newTargetY: number | null = null;
            if (movedDownOnUnindent) {
              const nextLayout = computeSlotsForList(
                nextUnchecked,
                hiddenChildIdsRef.current,
                rowHeightsRef.current
              );
              newTargetY = nextLayout.slotsById[itemId]?.y ?? null;
            }
            return { indentChanged: true, newTargetY, canNudgeHorizontal };
          }
        }
      }

      // 2. Vertical reordering (purely local state, hit-tested against exact measured slots)
      const now = Date.now();
      if (now - lastSwapAtRef.current < SWAP_COOLDOWN_MS) {
        return { indentChanged: false, newTargetY: null, canNudgeHorizontal };
      }

      const currentLayout = computeSlotsForList(
        curUnchecked,
        hiddenChildIdsRef.current,
        rowHeightsRef.current
      );
      const draggedSlot = currentLayout.slotsById[itemId];
      if (!draggedSlot) {
        return { indentChanged: false, newTargetY: null, canNudgeHorizontal };
      }

      const dragCenterY = dragTopY + draggedSlot.height / 2;
      const groupStart = groupIndices[0];
      const groupEnd = groupStart + groupIndices.length - 1;

      // Check neighbor group ABOVE
      if (groupStart > 0) {
        let aboveStart = groupStart - 1;
        if (isParentWithChildren) {
          while (aboveStart > 0 && (curUnchecked[aboveStart].indent ?? 0) === 1) {
            aboveStart -= 1;
          }
        }
        const firstAboveSlot = currentLayout.slotsById[curUnchecked[aboveStart].id];
        const lastAboveSlot = currentLayout.slotsById[curUnchecked[groupStart - 1].id];
        if (firstAboveSlot && lastAboveSlot) {
          const aboveTop = firstAboveSlot.y;
          const aboveBottom = lastAboveSlot.y + lastAboveSlot.height;
          const aboveTriggerY = aboveTop + (aboveBottom - aboveTop) * 0.52;
          if (dragCenterY < aboveTriggerY) {
            const res = moveChecklistItemOrGroupInUnchecked(currentAll, itemId, -1);
            if (res.moved) {
              lastSwapAtRef.current = now;
              dragPreviewRef.current = res.items;
              setDragPreviewAll(res.items);
              void Haptics.selectionAsync();
              return { indentChanged: false, newTargetY: null, canNudgeHorizontal };
            }
          }
        }
      }

      // Check neighbor group BELOW
      if (groupEnd < curUnchecked.length - 1) {
        let belowEnd = groupEnd + 1;
        if (isParentWithChildren) {
          while (
            belowEnd + 1 < curUnchecked.length &&
            (curUnchecked[belowEnd + 1].indent ?? 0) === 1
          ) {
            belowEnd += 1;
          }
        }
        const firstBelowSlot = currentLayout.slotsById[curUnchecked[groupEnd + 1].id];
        const lastBelowSlot = currentLayout.slotsById[curUnchecked[belowEnd].id];
        if (firstBelowSlot && lastBelowSlot) {
          const belowTop = firstBelowSlot.y;
          const belowBottom = lastBelowSlot.y + lastBelowSlot.height;
          const belowTriggerY = belowTop + (belowBottom - belowTop) * 0.48;
          if (dragCenterY > belowTriggerY) {
            const res = moveChecklistItemOrGroupInUnchecked(currentAll, itemId, 1);
            if (res.moved) {
              lastSwapAtRef.current = now;
              dragPreviewRef.current = res.items;
              setDragPreviewAll(res.items);
              void Haptics.selectionAsync();
              return { indentChanged: false, newTargetY: null, canNudgeHorizontal };
            }
          }
        }
      }

      return { indentChanged: false, newTargetY: null, canNudgeHorizontal };
    },
    [computeSlotsForList]
  );

  const handleRowDragEnd = useCallback(
    (_itemId: string, commit: boolean) => {
      const finalPreview = dragPreviewRef.current;
      const initialSnapshot = dragInitialSnapshotRef.current;

      dragPreviewRef.current = null;
      dragInitialSnapshotRef.current = null;
      lastSwapAtRef.current = 0;

      setDraggingItemId(null);
      setFrozenUnchecked(null);
      setDragPreviewAll(null);
      setLockedDragHeight(null);
      onDragStateChange?.(false);

      if (commit && finalPreview && initialSnapshot && finalPreview !== initialSnapshot) {
        const changed =
          finalPreview.length !== initialSnapshot.length ||
          finalPreview.some(
            (it, idx) =>
              it.id !== initialSnapshot[idx]?.id ||
              (it.indent ?? 0) !== (initialSnapshot[idx]?.indent ?? 0)
          );
        if (changed) {
          itemsRef.current = finalPreview;
          onChangeItems(finalPreview);
        }
      }
    },
    [onChangeItems, onDragStateChange]
  );

  const containerHeight =
    draggingItemId !== null && lockedDragHeight !== null
      ? Math.max(lockedDragHeight, totalHeight)
      : totalHeight;

  return (
    <View className="pb-6">
      {/* Unchecked Items (Fixed DOM order during drag -> zero Android ViewGroup interruptions) */}
      <View
        style={{
          height: containerHeight,
          position: 'relative',
          overflow: 'visible',
        }}
      >
        {renderedUnchecked.map((item) => {
          const slot: RowSlot = slotsById[item.id] ?? {
            y: 0,
            height: rowHeightsRef.current[item.id] ?? DEFAULT_ROW_HEIGHT_PX,
            hidden: false,
            indent: (item.indent ?? 0) === 1 ? 1 : 0,
            childCount: 0,
          };

          return (
            <UncheckedChecklistRow
              key={item.id}
              item={item}
              uncheckedIndex={logicalIndexById.get(item.id) ?? 0}
              slot={slot}
              isAnyDragging={draggingItemId !== null}
              isActiveRow={draggingItemId === item.id}
              editable={editable}
              cardBgColor={colors.card}
              primaryColor={colors.primary}
              brandTextColor={colors.brandText}
              borderColor={colors.border}
              foregroundColor={colors.foreground}
              mutedForegroundColor={colors.mutedForeground}
              registerInputRef={registerInputRef}
              onMeasureRowHeight={handleMeasureRowHeight}
              onToggle={handleToggleItem}
              onChangeText={handleChangeText}
              onInsertAfter={handleInsertAfter}
              onBackspaceEmpty={handleBackspaceOnEmpty}
              onDelete={handleDeleteItem}
              onFocus={handleRowFocus}
              onBlur={handleRowBlur}
              onHandleTouchDown={handleTouchDown}
              onRowDragStart={handleRowDragStart}
              onRowDragMove={handleRowDragMove}
              onRowDragEnd={handleRowDragEnd}
            />
          );
        })}
      </View>

      {/* + List Item Row */}
      {editable ? (
        <Pressable
          onPress={handleAddItemAtBottom}
          className="mt-2 flex-row items-center gap-2.5 rounded-xl px-2 py-2 active:opacity-75"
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
                    const next = uncheckAllChecklistItems(itemsRef.current);
                    itemsRef.current = next;
                    onChangeItems(next);
                  }}
                  hitSlop={6}
                  className="active:opacity-70"
                >
                  <Text className="text-xs text-brand-text">Uncheck all</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    const next = deleteCheckedChecklistItems(itemsRef.current);
                    itemsRef.current = next;
                    onChangeItems(next);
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
              {checked.map((item) => {
                const isChild = (item.indent ?? 0) === 1;
                return (
                  <View
                    key={item.id}
                    style={{ paddingLeft: isChild ? 30 : 8 }}
                    className="flex-row items-center gap-2.5 py-1 pr-2 opacity-70"
                  >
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
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

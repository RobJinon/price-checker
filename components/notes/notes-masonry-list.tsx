import * as Haptics from 'expo-haptics';
import {
  Archive,
  ClipboardList,
  Move,
  Search,
  Trash2,
  Users,
} from 'lucide-react-native';
import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { NoteCard } from '@/components/notes/note-card';
import { Text } from '@/components/ui/text';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import {
  NoteItem,
  NoteLabel,
  NoteLayoutMode,
  NotesNavView,
} from '@/data/notes-types';
import {
  estimateNoteCardHeight,
  splitPinnedNotes,
} from '@/lib/notes-helpers';

const CARD_GAP = 10;
const HOLD_ACTIVATION_MS = 260;
const DRAG_MOVE_THRESHOLD_PX = 8;
const SWAP_COOLDOWN_MS = 115;
const SAME_TARGET_HYSTERESIS_PX = 24;

type CardSlot = {
  x: number;
  y: number;
  width: number;
  height: number;
  index: number;
};

type DragPhase = 'idle' | 'holding' | 'dragging';

type DraggableNoteSlotProps = {
  note: NoteItem;
  slot: CardSlot;
  layout: NoteLayoutMode;
  canDrag: boolean;
  isSectionDragging: boolean;
  isActiveCard: boolean;
  isSelected: boolean;
  labelsById: Map<string, NoteLabel>;
  canSyncCloud: boolean;
  onMeasureHeight: (noteId: string, height: number) => void;
  onOpenNote: (note: NoteItem) => void;
  onLongPressNote?: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onToggleCheckItem: (noteId: string, itemId: string) => void;
  onRequestDeleteOrLeave: (note: NoteItem) => void;
  onRestoreNote: (note: NoteItem) => void;
  onSwipeOpen: (methods: SwipeableMethods | null) => void;
  closeOpenSwipeable: () => void;
  getScrollOffset: () => number;
  registerScrollTick: (cb: (() => void) | null) => void;
  onHoldStart: (noteId: string) => void;
  onDragStartMoving: (noteId: string) => void;
  onDragPosition: (
    noteId: string,
    centerX: number,
    centerY: number,
    pointerAbsoluteY: number
  ) => void;
  onDragFinish: (noteId: string, didDrag: boolean) => void;
};

function DraggableNoteSlot({
  note,
  slot,
  layout,
  canDrag,
  isSectionDragging,
  isActiveCard,
  isSelected,
  labelsById,
  canSyncCloud,
  onMeasureHeight,
  onOpenNote,
  onLongPressNote,
  onTogglePin,
  onToggleCheckItem,
  onRequestDeleteOrLeave,
  onRestoreNote,
  onSwipeOpen,
  closeOpenSwipeable,
  getScrollOffset,
  registerScrollTick,
  onHoldStart,
  onDragStartMoving,
  onDragPosition,
  onDragFinish,
}: DraggableNoteSlotProps) {
  const posX = useSharedValue(slot.x);
  const posY = useSharedValue(slot.y);
  const widthSv = useSharedValue(slot.width);
  const scaleSv = useSharedValue(1);
  const zIndexSv = useSharedValue(1);

  const hasMountedRef = useRef(false);
  const wasActiveRef = useRef(false);
  const suppressPressRef = useRef(false);
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isHoldingRef = useRef(false);
  const hasDraggedRef = useRef(false);
  const startPosRef = useRef({ x: slot.x, y: slot.y });
  const startScrollYRef = useRef(0);
  const lastTranslationRef = useRef({ x: 0, y: 0 });
  const lastPointerAbsYRef = useRef(0);

  // Keep latest props in refs so memoized Gesture.Pan stays stable across renders
  const slotRef = useRef(slot);
  slotRef.current = slot;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const noteRef = useRef(note);
  noteRef.current = note;
  const callbacksRef = useRef({
    closeOpenSwipeable,
    getScrollOffset,
    registerScrollTick,
    onHoldStart,
    onDragStartMoving,
    onDragPosition,
    onDragFinish,
    onLongPressNote,
  });
  callbacksRef.current = {
    closeOpenSwipeable,
    getScrollOffset,
    registerScrollTick,
    onHoldStart,
    onDragStartMoving,
    onDragPosition,
    onDragFinish,
    onLongPressNote,
  };

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current) {
        clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
      // Failsafe: if this card unmounts mid-hold/drag (e.g., remote sync deletion),
      // always release the parent section drag state so the UI never gets stuck.
      if (isHoldingRef.current) {
        isHoldingRef.current = false;
        hasDraggedRef.current = false;
        callbacksRef.current.registerScrollTick(null);
        callbacksRef.current.onDragFinish(noteRef.current.id, false);
      }
    };
  }, []);

  // Sync card position & width whenever its computed layout slot updates
  useEffect(() => {
    widthSv.value = slot.width;

    if (isActiveCard) {
      wasActiveRef.current = true;
      return;
    }

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      posX.value = slot.x;
      posY.value = slot.y;
      return;
    }

    if (wasActiveRef.current) {
      wasActiveRef.current = false;
      posX.value = withSpring(slot.x, { damping: 22, stiffness: 260 });
      posY.value = withSpring(slot.y, { damping: 22, stiffness: 260 });
      return;
    }

    if (isSectionDragging) {
      posX.value = withTiming(slot.x, { duration: 180 });
      posY.value = withTiming(slot.y, { duration: 180 });
    } else {
      posX.value = slot.x;
      posY.value = slot.y;
    }
  }, [isActiveCard, isSectionDragging, posX, posY, slot.width, slot.x, slot.y, widthSv]);

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canDrag)
        .runOnJS(true)
        .activateAfterLongPress(HOLD_ACTIVATION_MS)
        .onStart((e) => {
          const cb = callbacksRef.current;
          const currentSlot = slotRef.current;

          cb.closeOpenSwipeable();
          if (suppressTimerRef.current) {
            clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = null;
          }
          suppressPressRef.current = true;
          isHoldingRef.current = true;
          hasDraggedRef.current = false;
          startPosRef.current = { x: currentSlot.x, y: currentSlot.y };
          startScrollYRef.current = cb.getScrollOffset();
          lastTranslationRef.current = { x: 0, y: 0 };
          lastPointerAbsYRef.current = e.absoluteY;

          posX.value = currentSlot.x;
          posY.value = currentSlot.y;
          zIndexSv.value = 100;
          scaleSv.value = withSpring(1.035, { damping: 18, stiffness: 280 });
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

          cb.onHoldStart(noteRef.current.id);
          cb.registerScrollTick(() => {
            if (!hasDraggedRef.current) return;
            const latestCb = callbacksRef.current;
            const latestSlot = slotRef.current;
            const scrollDelta = latestCb.getScrollOffset() - startScrollYRef.current;
            const tx = lastTranslationRef.current.x;
            const ty = lastTranslationRef.current.y;
            const nextX =
              layoutRef.current === 'list'
                ? Math.max(-18, Math.min(18, tx * 0.16))
                : startPosRef.current.x + tx;
            const nextY = startPosRef.current.y + ty + scrollDelta;
            posX.value = nextX;
            posY.value = nextY;
            latestCb.onDragPosition(
              noteRef.current.id,
              nextX + latestSlot.width / 2,
              nextY + latestSlot.height / 2,
              lastPointerAbsYRef.current
            );
          });
        })
        .onUpdate((e) => {
          if (!isHoldingRef.current) return;
          const cb = callbacksRef.current;
          const currentSlot = slotRef.current;

          lastTranslationRef.current = { x: e.translationX, y: e.translationY };
          lastPointerAbsYRef.current = e.absoluteY;

          if (
            !hasDraggedRef.current &&
            Math.hypot(e.translationX, e.translationY) >= DRAG_MOVE_THRESHOLD_PX
          ) {
            hasDraggedRef.current = true;
            cb.onDragStartMoving(noteRef.current.id);
          }

          if (!hasDraggedRef.current) return;

          const scrollDelta = cb.getScrollOffset() - startScrollYRef.current;
          const nextX =
            layoutRef.current === 'list'
              ? Math.max(-18, Math.min(18, e.translationX * 0.16))
              : startPosRef.current.x + e.translationX;
          const nextY = startPosRef.current.y + e.translationY + scrollDelta;

          posX.value = nextX;
          posY.value = nextY;

          cb.onDragPosition(
            noteRef.current.id,
            nextX + currentSlot.width / 2,
            nextY + currentSlot.height / 2,
            e.absoluteY
          );
        })
        .onEnd((_e, success) => {
          const cb = callbacksRef.current;
          const didDrag = hasDraggedRef.current;
          const wasHolding = isHoldingRef.current;

          cb.registerScrollTick(null);
          isHoldingRef.current = false;
          hasDraggedRef.current = false;
          scaleSv.value = withSpring(1, { damping: 20, stiffness: 280 });
          zIndexSv.value = 1;

          cb.onDragFinish(noteRef.current.id, didDrag);

          // User held >= 260ms and lifted cleanly without dragging -> open Bottom Action Sheet
          if (success && wasHolding && !didDrag) {
            cb.onLongPressNote?.(noteRef.current);
          }
        })
        .onFinalize(() => {
          const cb = callbacksRef.current;
          cb.registerScrollTick(null);
          if (isHoldingRef.current) {
            isHoldingRef.current = false;
            hasDraggedRef.current = false;
            scaleSv.value = withSpring(1, { damping: 20, stiffness: 280 });
            zIndexSv.value = 1;
            cb.onDragFinish(noteRef.current.id, false);
          }
          if (suppressPressRef.current) {
            suppressTimerRef.current = setTimeout(() => {
              suppressPressRef.current = false;
              suppressTimerRef.current = null;
            }, 220);
          }
        }),
    [canDrag, posX, posY, scaleSv, zIndexSv]
  );

  const animatedStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    left: 0,
    top: 0,
    width: widthSv.value,
    zIndex: zIndexSv.value,
    elevation: zIndexSv.value > 1 ? 10 : 0,
    opacity: zIndexSv.value > 1 ? 0.96 : 1,
    transform: [
      { translateX: posX.value },
      { translateY: posY.value },
      { scale: scaleSv.value },
    ],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <GestureDetector gesture={dragGesture}>
        <View
          onLayout={(e) => {
            const measured = Math.round(e.nativeEvent.layout.height);
            if (measured > 0) {
              onMeasureHeight(note.id, measured);
            }
          }}
        >
          <NoteCard
            note={note}
            labelsById={labelsById}
            layout={layout}
            canSyncCloud={canSyncCloud}
            isSelected={isSelected}
            isDragging={isActiveCard}
            suppressPressRef={suppressPressRef}
            onPress={onOpenNote}
            onLongPress={canDrag ? undefined : onLongPressNote}
            onTogglePin={onTogglePin}
            onToggleCheckItem={onToggleCheckItem}
            onRequestDeleteOrLeave={onRequestDeleteOrLeave}
            onRestore={onRestoreNote}
            onSwipeOpen={onSwipeOpen}
          />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

type DraggableNotesSectionProps = {
  sectionKey: 'pinned' | 'others';
  items: NoteItem[];
  layout: NoteLayoutMode;
  sectionWidth: number;
  allowReorder: boolean;
  labelsById: Map<string, NoteLabel>;
  canSyncCloud: boolean;
  selectedNoteId: string | null;
  onOpenNote: (note: NoteItem) => void;
  onLongPressNote?: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onToggleCheckItem: (noteId: string, itemId: string) => void;
  onRequestDeleteOrLeave: (note: NoteItem) => void;
  onRestoreNote: (note: NoteItem) => void;
  onSwipeOpen: (methods: SwipeableMethods | null) => void;
  closeOpenSwipeable: () => void;
  getScrollOffset: () => number;
  registerScrollTick: (cb: (() => void) | null) => void;
  onPointerMove: (absoluteY: number) => void;
  onDragPhaseChange: (section: 'pinned' | 'others', phase: DragPhase) => void;
  onCommitReorder?: (orderedIds: string[]) => void;
};

function DraggableNotesSection({
  sectionKey,
  items,
  layout,
  sectionWidth,
  allowReorder,
  labelsById,
  canSyncCloud,
  selectedNoteId,
  onOpenNote,
  onLongPressNote,
  onTogglePin,
  onToggleCheckItem,
  onRequestDeleteOrLeave,
  onRestoreNote,
  onSwipeOpen,
  closeOpenSwipeable,
  getScrollOffset,
  registerScrollTick,
  onPointerMove,
  onDragPhaseChange,
  onCommitReorder,
}: DraggableNotesSectionProps) {
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});
  const [previewOrderIds, setPreviewOrderIds] = useState<string[] | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const measuredHeightsRef = useRef<Record<string, number>>({});
  const previewOrderRef = useRef<string[] | null>(null);
  const activeNoteIdRef = useRef<string | null>(null);
  activeNoteIdRef.current = activeNoteId;
  const lastSwapRef = useRef<{
    targetId: string;
    x: number;
    y: number;
    time: number;
  } | null>(null);

  const itemsById = useMemo(() => new Map(items.map((n) => [n.id, n])), [items]);
  const propIds = useMemo(() => items.map((n) => n.id), [items]);
  const propIdsRef = useRef(propIds);
  propIdsRef.current = propIds;

  // Reset cached card heights when switching between Grid (half-width) and List (full-width)
  useEffect(() => {
    measuredHeightsRef.current = {};
    setMeasuredHeights({});
  }, [layout]);

  const effectiveOrderIds = useMemo(() => {
    if (!previewOrderIds) return propIds;
    const valid = previewOrderIds.filter((id) => itemsById.has(id));
    for (const id of propIds) {
      if (!valid.includes(id)) valid.push(id);
    }
    return valid;
  }, [itemsById, previewOrderIds, propIds]);

  const effectiveOrderRef = useRef(effectiveOrderIds);
  effectiveOrderRef.current = effectiveOrderIds;

  const { slotsById, totalHeight } = useMemo(() => {
    const safeWidth = Math.max(200, sectionWidth);
    const numCols = layout === 'grid' ? 2 : 1;
    const colWidth = numCols === 2 ? (safeWidth - CARD_GAP) / 2 : safeWidth;
    const slots: Record<string, CardSlot> = {};

    if (numCols === 1) {
      let y = 0;
      effectiveOrderIds.forEach((id, index) => {
        const note = itemsById.get(id);
        if (!note) return;
        const height = measuredHeights[id] ?? estimateNoteCardHeight(note);
        slots[id] = { x: 0, y, width: colWidth, height, index };
        y += height + CARD_GAP;
      });
      return { slotsById: slots, totalHeight: Math.max(0, y - CARD_GAP) };
    }

    let leftY = 0;
    let rightY = 0;
    effectiveOrderIds.forEach((id, index) => {
      const note = itemsById.get(id);
      if (!note) return;
      const height = measuredHeights[id] ?? estimateNoteCardHeight(note);
      const placeLeft = leftY <= rightY;
      const x = placeLeft ? 0 : colWidth + CARD_GAP;
      const y = placeLeft ? leftY : rightY;
      slots[id] = { x, y, width: colWidth, height, index };
      if (placeLeft) {
        leftY += height + CARD_GAP;
      } else {
        rightY += height + CARD_GAP;
      }
    });

    const maxH = Math.max(leftY, rightY);
    return { slotsById: slots, totalHeight: Math.max(0, maxH - CARD_GAP) };
  }, [effectiveOrderIds, itemsById, layout, measuredHeights, sectionWidth]);

  const slotsByIdRef = useRef(slotsById);
  slotsByIdRef.current = slotsById;
  const totalHeightRef = useRef(totalHeight);
  totalHeightRef.current = totalHeight;
  const sectionWidthRef = useRef(sectionWidth);
  sectionWidthRef.current = sectionWidth;

  const handleMeasureHeight = useCallback((noteId: string, height: number) => {
    if (activeNoteIdRef.current !== null) return;
    const prev = measuredHeightsRef.current[noteId];
    if (prev !== undefined && Math.abs(prev - height) <= 1) return;
    measuredHeightsRef.current = { ...measuredHeightsRef.current, [noteId]: height };
    setMeasuredHeights(measuredHeightsRef.current);
  }, []);

  const handleHoldStart = useCallback(
    (noteId: string) => {
      lastSwapRef.current = null;
      previewOrderRef.current = propIdsRef.current;
      setPreviewOrderIds(propIdsRef.current);
      setActiveNoteId(noteId);
      onDragPhaseChange(sectionKey, 'holding');
    },
    [onDragPhaseChange, sectionKey]
  );

  const handleDragStartMoving = useCallback(
    (_noteId: string) => {
      onDragPhaseChange(sectionKey, 'dragging');
    },
    [onDragPhaseChange, sectionKey]
  );

  const handleDragPosition = useCallback(
    (draggedId: string, centerX: number, centerY: number, pointerAbsoluteY: number) => {
      onPointerMove(pointerAbsoluteY);

      const now = Date.now();
      const lastSwap = lastSwapRef.current;
      if (lastSwap && now - lastSwap.time < SWAP_COOLDOWN_MS) {
        return;
      }

      const currentOrder = previewOrderRef.current ?? effectiveOrderRef.current;
      const currentSlots = slotsByIdRef.current;
      const fromIndex = currentOrder.indexOf(draggedId);
      if (fromIndex < 0) return;

      const maxH = Math.max(1, totalHeightRef.current);
      const maxW = Math.max(1, sectionWidthRef.current);
      const hitX = Math.max(1, Math.min(maxW - 1, centerX));
      const hitY = Math.max(1, Math.min(maxH - 1, centerY));

      let targetId: string | null = null;
      let targetIndex = -1;

      for (let i = 0; i < currentOrder.length; i += 1) {
        const candidateId = currentOrder[i];
        if (candidateId === draggedId) continue;
        const rect = currentSlots[candidateId];
        if (!rect) continue;

        const inY = hitY >= rect.y && hitY <= rect.y + rect.height;
        const inX =
          layout === 'list' ? true : hitX >= rect.x && hitX <= rect.x + rect.width;

        if (inX && inY) {
          targetId = candidateId;
          targetIndex = i;
          break;
        }
      }

      // If dropped in trailing empty space of an uneven 2-column grid, target the last slot
      if (!targetId && layout === 'grid' && centerY > maxH - 40) {
        const lastId = currentOrder[currentOrder.length - 1];
        if (lastId && lastId !== draggedId) {
          targetId = lastId;
          targetIndex = currentOrder.length - 1;
        }
      }

      if (!targetId || targetIndex < 0 || targetIndex === fromIndex) return;

      if (
        lastSwap &&
        lastSwap.targetId === targetId &&
        Math.hypot(centerX - lastSwap.x, centerY - lastSwap.y) < SAME_TARGET_HYSTERESIS_PX
      ) {
        return;
      }

      const nextOrder = [...currentOrder];
      const [moved] = nextOrder.splice(fromIndex, 1);
      nextOrder.splice(targetIndex, 0, moved);

      lastSwapRef.current = { targetId, x: centerX, y: centerY, time: now };
      previewOrderRef.current = nextOrder;
      setPreviewOrderIds(nextOrder);
      void Haptics.selectionAsync();
    },
    [layout, onPointerMove]
  );

  const handleDragFinish = useCallback(
    (_noteId: string, didDrag: boolean) => {
      const finalOrder = previewOrderRef.current;
      const initialOrder = propIdsRef.current;

      setActiveNoteId(null);
      setPreviewOrderIds(null);
      previewOrderRef.current = null;
      lastSwapRef.current = null;
      onDragPhaseChange(sectionKey, 'idle');

      if (didDrag && finalOrder && finalOrder.length > 1) {
        const orderChanged = finalOrder.some((id, idx) => id !== initialOrder[idx]);
        if (orderChanged) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onCommitReorder?.(finalOrder);
        }
      }
    },
    [onCommitReorder, onDragPhaseChange, sectionKey]
  );

  const canDragSection = allowReorder && items.length > 1;
  const isSectionDragging = activeNoteId !== null;

  return (
    <View
      style={{
        height: totalHeight,
        position: 'relative',
        overflow: 'visible',
      }}
    >
      {items.map((note) => {
        const slot = slotsById[note.id] ?? {
          x: 0,
          y: 0,
          width: layout === 'grid' ? (Math.max(200, sectionWidth) - CARD_GAP) / 2 : Math.max(200, sectionWidth),
          height: estimateNoteCardHeight(note),
          index: 0,
        };

        return (
          <DraggableNoteSlot
            key={note.id}
            note={note}
            slot={slot}
            layout={layout}
            canDrag={canDragSection}
            isSectionDragging={isSectionDragging}
            isActiveCard={activeNoteId === note.id}
            isSelected={selectedNoteId === note.id}
            labelsById={labelsById}
            canSyncCloud={canSyncCloud}
            onMeasureHeight={handleMeasureHeight}
            onOpenNote={onOpenNote}
            onLongPressNote={onLongPressNote}
            onTogglePin={onTogglePin}
            onToggleCheckItem={onToggleCheckItem}
            onRequestDeleteOrLeave={onRequestDeleteOrLeave}
            onRestoreNote={onRestoreNote}
            onSwipeOpen={onSwipeOpen}
            closeOpenSwipeable={closeOpenSwipeable}
            getScrollOffset={getScrollOffset}
            registerScrollTick={registerScrollTick}
            onHoldStart={handleHoldStart}
            onDragStartMoving={handleDragStartMoving}
            onDragPosition={handleDragPosition}
            onDragFinish={handleDragFinish}
          />
        );
      })}
    </View>
  );
}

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
  onReorderNotes?: (orderedIds: string[]) => void;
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
  onReorderNotes,
  onTogglePin,
  onToggleCheckItem,
  onRequestDeleteOrLeave,
  onRestoreNote,
}: NotesMasonryListProps) {
  const { width: windowWidth } = useWindowDimensions();
  const { colors } = useAppTheme();
  const { setDragSyncPaused } = useNotes();

  const containerRef = useRef<View>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const activeSwipeRef = useRef<SwipeableMethods | null>(null);

  const [sectionWidth, setSectionWidth] = useState(() => Math.max(240, windowWidth - 32));
  const [dragPhase, setDragPhase] = useState<DragPhase>('idle');
  const [activeSection, setActiveSection] = useState<'pinned' | 'others' | null>(null);

  const scrollOffsetRef = useRef(0);
  const contentHeightRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const viewportTopRef = useRef(0);
  const pointerAbsYRef = useRef<number | null>(null);
  const autoScrollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeDragScrollTickRef: MutableRefObject<(() => void) | null> = useRef(null);

  const labelsById = useMemo(
    () => new Map(labels.map((label) => [label.id, label])),
    [labels]
  );

  const stopAutoScroll = useCallback(() => {
    if (autoScrollIntervalRef.current) {
      clearInterval(autoScrollIntervalRef.current);
      autoScrollIntervalRef.current = null;
    }
    pointerAbsYRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      stopAutoScroll();
      setDragSyncPaused(false);
    };
  }, [setDragSyncPaused, stopAutoScroll]);

  const handleSwipeOpen = useCallback((methods: SwipeableMethods | null) => {
    if (activeSwipeRef.current && activeSwipeRef.current !== methods) {
      activeSwipeRef.current.close();
    }
    activeSwipeRef.current = methods;
  }, []);

  const closeOpenSwipeable = useCallback(() => {
    if (activeSwipeRef.current) {
      activeSwipeRef.current.close();
      activeSwipeRef.current = null;
    }
  }, []);

  const getScrollOffset = useCallback(() => scrollOffsetRef.current, []);

  const registerScrollTick = useCallback((cb: (() => void) | null) => {
    activeDragScrollTickRef.current = cb;
  }, []);

  const handlePointerMove = useCallback(
    (absoluteY: number) => {
      pointerAbsYRef.current = absoluteY;
      if (autoScrollIntervalRef.current) return;

      autoScrollIntervalRef.current = setInterval(() => {
        const y = pointerAbsYRef.current;
        if (y === null) return;

        const top = viewportTopRef.current;
        const height = viewportHeightRef.current;
        if (height <= 0) return;

        const maxScroll = Math.max(0, contentHeightRef.current - height);
        if (maxScroll <= 0) return;

        let delta = 0;
        const topZone = top + 72;
        const bottomZone = top + height - 96;
        if (y < topZone) {
          const ratio = Math.min(1, (topZone - y) / 72);
          delta = -(4 + Math.round(ratio * 8));
        } else if (y > bottomZone) {
          const ratio = Math.min(1, (y - bottomZone) / 96);
          delta = 4 + Math.round(ratio * 8);
        }

        if (delta === 0) return;

        const nextOffset = Math.max(0, Math.min(maxScroll, scrollOffsetRef.current + delta));
        if (nextOffset === scrollOffsetRef.current) return;

        scrollOffsetRef.current = nextOffset;
        scrollViewRef.current?.scrollTo({ y: nextOffset, animated: false });
        activeDragScrollTickRef.current?.();
      }, 16);
    },
    []
  );

  const handleDragPhaseChange = useCallback(
    (section: 'pinned' | 'others', phase: DragPhase) => {
      setDragPhase(phase);
      setActiveSection(phase === 'idle' ? null : section);
      setDragSyncPaused(phase !== 'idle');

      if (phase === 'holding') {
        containerRef.current?.measureInWindow((_x, y, _w, h) => {
          viewportTopRef.current = y;
          if (h > 0) viewportHeightRef.current = h;
        });
      } else if (phase === 'idle') {
        stopAutoScroll();
      }
    },
    [setDragSyncPaused, stopAutoScroll]
  );

  const allowReorder =
    Boolean(onReorderNotes) &&
    navView !== 'trash' &&
    searchQuery.trim().length === 0;

  const showPinnedSections = navView !== 'archive' && navView !== 'trash';
  const { pinned, others } = useMemo(
    () => (showPinnedSections ? splitPinnedNotes(notes) : { pinned: [], others: notes }),
    [notes, showPinnedSections]
  );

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

  const isInteractingWithDrag = dragPhase !== 'idle';

  return (
    <View
      ref={containerRef}
      className="relative flex-1"
      onLayout={(e) => {
        const nextViewportH = e.nativeEvent.layout.height;
        if (nextViewportH > 0) viewportHeightRef.current = nextViewportH;
        const innerWidth = Math.max(200, Math.floor(e.nativeEvent.layout.width - 32));
        setSectionWidth((prev) => (Math.abs(prev - innerWidth) > 1 ? innerWidth : prev));
      }}
    >
      {/* Subtle Lift / Drag Hint Pill */}
      {isInteractingWithDrag ? (
        <Animated.View
          entering={FadeIn.duration(140)}
          pointerEvents="none"
          style={{ zIndex: 60 }}
          className="absolute inset-x-0 top-2 items-center px-4"
        >
          <View
            style={{
              backgroundColor: colors.card,
              borderColor: colors.primary,
            }}
            className="flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 shadow-md"
          >
            <Move size={12} color={colors.brandText} />
            <Text className="text-xs text-foreground">
              {dragPhase === 'holding'
                ? 'Drag to rearrange • Release for actions'
                : 'Drop to save order'}
            </Text>
          </View>
        </Animated.View>
      ) : null}

      <ScrollView
        ref={scrollViewRef}
        className="flex-1"
        scrollEnabled={!isInteractingWithDrag}
        scrollEventThrottle={16}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        onContentSizeChange={(_w, h) => {
          contentHeightRef.current = h;
        }}
        contentContainerClassName={
          notes.length === 0 ? 'flex-grow' : 'px-4 pb-28 pt-3 gap-4'
        }
        keyboardShouldPersistTaps="handled"
        refreshControl={
          canSyncCloud ? (
            <RefreshControl
              enabled={!isInteractingWithDrag}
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
              <View
                style={{
                  zIndex: activeSection === 'pinned' ? 20 : 1,
                  overflow: 'visible',
                }}
                className="gap-2"
              >
                <Text className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Pinned
                </Text>
                <DraggableNotesSection
                  sectionKey="pinned"
                  items={pinned}
                  layout={layout}
                  sectionWidth={sectionWidth}
                  allowReorder={allowReorder}
                  labelsById={labelsById}
                  canSyncCloud={canSyncCloud}
                  selectedNoteId={selectedNoteId}
                  onOpenNote={onOpenNote}
                  onLongPressNote={onLongPressNote}
                  onTogglePin={onTogglePin}
                  onToggleCheckItem={onToggleCheckItem}
                  onRequestDeleteOrLeave={onRequestDeleteOrLeave}
                  onRestoreNote={onRestoreNote}
                  onSwipeOpen={handleSwipeOpen}
                  closeOpenSwipeable={closeOpenSwipeable}
                  getScrollOffset={getScrollOffset}
                  registerScrollTick={registerScrollTick}
                  onPointerMove={handlePointerMove}
                  onDragPhaseChange={handleDragPhaseChange}
                  onCommitReorder={onReorderNotes}
                />
              </View>
            ) : null}

            {others.length > 0 ? (
              <View
                style={{
                  zIndex: activeSection === 'others' ? 20 : 1,
                  overflow: 'visible',
                }}
                className="gap-2"
              >
                {pinned.length > 0 ? (
                  <Text className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Others
                  </Text>
                ) : null}
                <DraggableNotesSection
                  sectionKey="others"
                  items={others}
                  layout={layout}
                  sectionWidth={sectionWidth}
                  allowReorder={allowReorder}
                  labelsById={labelsById}
                  canSyncCloud={canSyncCloud}
                  selectedNoteId={selectedNoteId}
                  onOpenNote={onOpenNote}
                  onLongPressNote={onLongPressNote}
                  onTogglePin={onTogglePin}
                  onToggleCheckItem={onToggleCheckItem}
                  onRequestDeleteOrLeave={onRequestDeleteOrLeave}
                  onRestoreNote={onRestoreNote}
                  onSwipeOpen={handleSwipeOpen}
                  closeOpenSwipeable={closeOpenSwipeable}
                  getScrollOffset={getScrollOffset}
                  registerScrollTick={registerScrollTick}
                  onPointerMove={handlePointerMove}
                  onDragPhaseChange={handleDragPhaseChange}
                  onCommitReorder={onReorderNotes}
                />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

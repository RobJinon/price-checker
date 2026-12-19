import { Portal } from '@rn-primitives/portal';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  CheckSquare,
  Eye,
  FileText,
  LogOut,
  Palette,
  Pin,
  Plus,
  RotateCcw,
  Share2,
  Tag,
  Trash2,
  UserPlus,
} from 'lucide-react-native';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EditorNavDrawer } from '@/components/navigation/editor-nav-drawer';
import { NoteChecklistEditor } from '@/components/notes/note-checklist-editor';
import { NoteColorPicker } from '@/components/notes/note-color-picker';
import {
  NoteRichTextEditor,
  type NoteRichTextEditorHandle,
  type RichTextSelectionState,
} from '@/components/notes/note-rich-text-editor';
import { NotesToastTone } from '@/components/notes/notes-toast';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { resolveNoteColorSurface } from '@/constants/note-colors';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useAuth } from '@/context/auth-context';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import {
  ChecklistItem,
  NoteItem,
  RichTextBlock,
  RichTextSize,
} from '@/data/notes-types';
import {
  canEditNote,
  checklistToRichTextBlocks,
  computeNotePlainText,
  getAvatarColorForKey,
  getCollaboratorInitials,
  isNoteCollaborative,
  isNoteOwner,
  richTextBlocksToChecklist,
} from '@/lib/notes-helpers';

const TEXT_SIZE_OPTIONS: { size: RichTextSize; label: string }[] = [
  { size: 'sm', label: 'Sm' },
  { size: 'md', label: 'Body' },
  { size: 'lg', label: 'H2' },
  { size: 'xl', label: 'H1' },
];

function serializeRichBlocksForCompare(blocks: RichTextBlock[]): string {
  return JSON.stringify(
    blocks.map((block) => ({
      size: block.size,
      spans: block.spans.map((span) => ({
        text: span.text,
        bold: Boolean(span.bold),
        italic: Boolean(span.italic),
      })),
    }))
  );
}

function serializeChecklistForCompare(items: ChecklistItem[]): string {
  return JSON.stringify(
    items.map((item) => ({
      id: item.id,
      text: item.text,
      checked: item.checked,
      indent: item.indent ?? 0,
    }))
  );
}

type NoteEditorDialogProps = {
  note: NoteItem | null;
  visible?: boolean;
  isNewNote?: boolean;
  canSyncCloud: boolean;
  presenceBarSlot?: ReactNode;
  onClose: (noteId: string, wasEmptyNewNote: boolean) => void;
  onCloseToAllNotes?: (noteId: string, wasEmptyNewNote: boolean) => void;
  onNavigateToTab?: (routeName: string) => void;
  onOpenCollaborators: (note: NoteItem) => void;
  onOpenShareCopy: (note: NoteItem) => void;
  onRequestDeleteOrLeave: (note: NoteItem) => void;
  onOpenLabelManager: () => void;
  onNotify?: (
    message: string,
    options?: { tone?: NotesToastTone; actionLabel?: string; onAction?: () => void }
  ) => void;
};

type NoteEditorSessionProps = Omit<NoteEditorDialogProps, 'note' | 'visible'> & {
  note: NoteItem;
};

export function NoteEditorDialog(props: NoteEditorDialogProps) {
  if (!props.note || props.visible === false) return null;
  return <NoteEditorSession key={props.note.id} {...props} note={props.note} />;
}

function NoteEditorSession({
  note,
  isNewNote = false,
  canSyncCloud,
  presenceBarSlot,
  onClose,
  onCloseToAllNotes,
  onNavigateToTab,
  onOpenCollaborators,
  onOpenShareCopy,
  onRequestDeleteOrLeave,
  onOpenLabelManager,
  onNotify,
}: NoteEditorSessionProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors, preferences } = useAppTheme();
  const { user } = useAuth();
  const { showConfirm } = useAlertDialog();
  const {
    labels,
    updateNoteContent,
    toggleNotePin,
    toggleNoteArchive,
    restoreNoteFromTrash,
    toggleNoteLabel,
    setNoteColor,
    setDragSyncPaused,
    setEditingSyncPaused,
  } = useNotes();

  const richEditorRef = useRef<NoteRichTextEditorHandle>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editingBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocalWriteRef = useRef<number>(0);
  const scrollYRef = useRef<number>(0);
  const scrollViewportHeightRef = useRef<number>(0);
  const checklistOffsetYRef = useRef<number>(0);
  const focusedChecklistRowRef = useRef<{
    itemId: string;
    rowY: number;
    rowHeight: number;
  } | null>(null);
  const isTitleFocusedRef = useRef<boolean>(false);
  const noteRef = useRef(note);
  noteRef.current = note;

  const [draftTitle, setDraftTitle] = useState(() => note.title);
  const [draftTextDoc, setDraftTextDoc] = useState<RichTextBlock[]>(() => note.textDoc);
  const [draftChecklist, setDraftChecklist] = useState<ChecklistItem[]>(() => note.checklist);
  const [externalSyncKey, setExternalSyncKey] = useState(0);
  const [activePopover, setActivePopover] = useState<'none' | 'color' | 'labels'>('none');
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isDraggingChecklist, setIsDraggingChecklist] = useState(false);
  const [selectionState, setSelectionState] = useState<RichTextSelectionState>({
    bold: false,
    italic: false,
    size: 'md',
  });

  const draftRef = useRef({
    title: note.title,
    textDoc: note.textDoc,
    checklist: note.checklist,
  });

  // Sync draft state only when ANOTHER collaborator pushes a real remote change for this note
  useEffect(() => {
    // Never overwrite local editor cursor with our own sync / Realtime echo
    const isOwnEcho = Boolean(user?.id && note.updatedBy === user.id);
    const recentlyEditedLocally = Date.now() - lastLocalWriteRef.current < 1500;
    if (isOwnEcho || recentlyEditedLocally) {
      return;
    }

    const titleChanged = note.title !== draftRef.current.title;
    const textChanged =
      serializeRichBlocksForCompare(note.textDoc) !==
      serializeRichBlocksForCompare(draftRef.current.textDoc);
    const checklistChanged =
      serializeChecklistForCompare(note.checklist) !==
      serializeChecklistForCompare(draftRef.current.checklist);

    if (titleChanged && !isTitleFocusedRef.current) {
      setDraftTitle(note.title);
      draftRef.current.title = note.title;
    }
    if (textChanged) {
      setDraftTextDoc(note.textDoc);
      draftRef.current.textDoc = note.textDoc;
      setExternalSyncKey((k) => k + 1);
    }
    if (checklistChanged) {
      const focusedId = focusedChecklistRowRef.current?.itemId ?? null;
      const nextChecklist = focusedId
        ? note.checklist.map((remoteItem) => {
            if (remoteItem.id !== focusedId) return remoteItem;
            const localItem = draftRef.current.checklist.find((i) => i.id === focusedId);
            return localItem ? { ...remoteItem, text: localItem.text } : remoteItem;
          })
        : note.checklist;
      setDraftChecklist(nextChecklist);
      draftRef.current.checklist = nextChecklist;
    }
  }, [note, user?.id]);

  const flushDraft = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const currentNote = noteRef.current;
    if (!canEditNote(currentNote)) return;

    const hasChanges =
      draftRef.current.title !== currentNote.title ||
      serializeRichBlocksForCompare(draftRef.current.textDoc) !==
        serializeRichBlocksForCompare(currentNote.textDoc) ||
      serializeChecklistForCompare(draftRef.current.checklist) !==
        serializeChecklistForCompare(currentNote.checklist);
    if (!hasChanges) return;

    lastLocalWriteRef.current = Date.now();
    updateNoteContent(currentNote.id, {
      title: draftRef.current.title,
      textDoc: draftRef.current.textDoc,
      checklist: draftRef.current.checklist,
    });
  }, [updateNoteContent]);

  const flushDraftRef = useRef(flushDraft);
  flushDraftRef.current = flushDraft;

  const ensureFocusedRowVisible = useCallback(() => {
    const focused = focusedChecklistRowRef.current;
    const viewportHeight = scrollViewportHeightRef.current;
    if (!focused || viewportHeight <= 0 || !scrollViewRef.current) return;

    const rowTop = checklistOffsetYRef.current + focused.rowY;
    const rowBottom = rowTop + focused.rowHeight + 24;
    const currentScrollY = scrollYRef.current;

    if (rowBottom > currentScrollY + viewportHeight) {
      scrollViewRef.current.scrollTo({
        y: Math.max(0, rowBottom - viewportHeight),
        animated: true,
      });
    } else if (rowTop < currentScrollY) {
      scrollViewRef.current.scrollTo({
        y: Math.max(0, rowTop - 16),
        animated: true,
      });
    }
  }, []);

  const pauseEditingSync = useCallback(() => {
    if (editingBlurTimerRef.current) {
      clearTimeout(editingBlurTimerRef.current);
      editingBlurTimerRef.current = null;
    }
    setEditingSyncPaused(true);
  }, [setEditingSyncPaused]);

  const scheduleResumeEditingSync = useCallback(() => {
    if (editingBlurTimerRef.current) {
      clearTimeout(editingBlurTimerRef.current);
    }
    editingBlurTimerRef.current = setTimeout(() => {
      editingBlurTimerRef.current = null;
      if (!focusedChecklistRowRef.current && !isTitleFocusedRef.current) {
        flushDraftRef.current();
        setEditingSyncPaused(false);
      }
    }, 250);
  }, [setEditingSyncPaused]);

  // Flush any pending unsaved edits cleanly if the editor unmounts (e.g. tab switch) or app backgrounds
  useEffect(() => {
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushDraftRef.current();
      }
    });

    return () => {
      appStateSub.remove();
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (editingBlurTimerRef.current) {
        clearTimeout(editingBlurTimerRef.current);
        editingBlurTimerRef.current = null;
      }
      if (keyboardScrollTimerRef.current) {
        clearTimeout(keyboardScrollTimerRef.current);
        keyboardScrollTimerRef.current = null;
      }
      setDragSyncPaused(false);
      setEditingSyncPaused(false);
      flushDraftRef.current();
    };
  }, [setDragSyncPaused, setEditingSyncPaused]);

  // Auto-hide the bottom navigation swipe handle while the soft keyboard is visible,
  // keep the focused checklist row visible above the keyboard, and resume sync on keyboard hide
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setIsKeyboardVisible(true);
      setNavDrawerOpen(false);
      if (focusedChecklistRowRef.current || isTitleFocusedRef.current) {
        pauseEditingSync();
      }
      if (keyboardScrollTimerRef.current) {
        clearTimeout(keyboardScrollTimerRef.current);
      }
      keyboardScrollTimerRef.current = setTimeout(() => {
        keyboardScrollTimerRef.current = null;
        ensureFocusedRowVisible();
      }, 90);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (keyboardScrollTimerRef.current) {
        clearTimeout(keyboardScrollTimerRef.current);
        keyboardScrollTimerRef.current = null;
      }
      setIsKeyboardVisible(false);
      flushDraftRef.current();
      setEditingSyncPaused(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [ensureFocusedRowVisible, pauseEditingSync, setEditingSyncPaused]);

  const scheduleDraftSave = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      flushDraftRef.current();
    }, 220);
  }, []);

  const handleTitleChange = useCallback(
    (nextTitle: string) => {
      lastLocalWriteRef.current = Date.now();
      setDraftTitle(nextTitle);
      draftRef.current.title = nextTitle;
      scheduleDraftSave();
    },
    [scheduleDraftSave]
  );

  const handleTitleFocus = useCallback(() => {
    isTitleFocusedRef.current = true;
    pauseEditingSync();
  }, [pauseEditingSync]);

  const handleTitleBlur = useCallback(() => {
    isTitleFocusedRef.current = false;
    scheduleResumeEditingSync();
  }, [scheduleResumeEditingSync]);

  const handleBlocksChange = useCallback(
    (nextBlocks: RichTextBlock[]) => {
      lastLocalWriteRef.current = Date.now();
      setDraftTextDoc(nextBlocks);
      draftRef.current.textDoc = nextBlocks;
      scheduleDraftSave();
    },
    [scheduleDraftSave]
  );

  const handleChecklistChange = useCallback(
    (nextItems: ChecklistItem[]) => {
      lastLocalWriteRef.current = Date.now();
      setDraftChecklist(nextItems);
      draftRef.current.checklist = nextItems;
      scheduleDraftSave();
    },
    [scheduleDraftSave]
  );

  const handleChecklistRowFocus = useCallback(
    (itemId: string, rowY: number, rowHeight: number) => {
      focusedChecklistRowRef.current = { itemId, rowY, rowHeight };
      pauseEditingSync();
      requestAnimationFrame(() => {
        ensureFocusedRowVisible();
      });
    },
    [ensureFocusedRowVisible, pauseEditingSync]
  );

  const handleChecklistRowBlur = useCallback(
    (itemId: string) => {
      if (focusedChecklistRowRef.current?.itemId === itemId) {
        focusedChecklistRowRef.current = null;
      }
      scheduleResumeEditingSync();
    },
    [scheduleResumeEditingSync]
  );

  const handleChecklistDragStateChange = useCallback(
    (dragging: boolean) => {
      setIsDraggingChecklist(dragging);
      setDragSyncPaused(dragging);
    },
    [setDragSyncPaused]
  );

  const handleToggleMode = useCallback(() => {
    if (!note || !canEditNote(note)) return;
    flushDraft();

    if (note.mode === 'text') {
      const plain = computeNotePlainText('text', draftRef.current.textDoc, []);
      const convertedItems = richTextBlocksToChecklist(draftRef.current.textDoc, plain);
      setDraftChecklist(convertedItems);
      draftRef.current.checklist = convertedItems;
      lastLocalWriteRef.current = Date.now();
      updateNoteContent(note.id, {
        title: draftRef.current.title,
        mode: 'checklist',
        textDoc: draftRef.current.textDoc,
        checklist: convertedItems,
      });
      void Haptics.selectionAsync();
      onNotify?.('Switched to Checkbox Mode');
      return;
    }

    const checkedCount = draftRef.current.checklist.filter((i) => i.checked && i.text.trim()).length;
    const convertToText = (includeChecked: boolean) => {
      const convertedBlocks = checklistToRichTextBlocks(draftRef.current.checklist, {
        includeChecked,
        previousTextDoc: draftRef.current.textDoc,
      });
      setDraftTextDoc(convertedBlocks);
      draftRef.current.textDoc = convertedBlocks;
      lastLocalWriteRef.current = Date.now();
      updateNoteContent(note.id, {
        title: draftRef.current.title,
        mode: 'text',
        textDoc: convertedBlocks,
      });
      setExternalSyncKey((k) => k + 1);
      void Haptics.selectionAsync();
      onNotify?.('Switched to Text Mode');
    };

    if (checkedCount > 0) {
      showConfirm({
        title: 'Switch to Text Mode?',
        description: `This checklist has ${checkedCount} checked item${
          checkedCount === 1 ? '' : 's'
        }. Switching to Text Mode will combine all items into text lines.`,
        confirmLabel: 'Switch to Text',
        onConfirm: () => convertToText(true),
      });
    } else {
      convertToText(true);
    }
  }, [flushDraft, note, onNotify, showConfirm, updateNoteContent]);

  const computeIsEmptyUntouchedNew = useCallback(() => {
    const plainBody = computeNotePlainText(
      note.mode,
      draftRef.current.textDoc,
      draftRef.current.checklist
    ).trim();
    return (
      isNewNote &&
      !draftRef.current.title.trim() &&
      !plainBody &&
      note.color === 'default' &&
      note.labelIds.length === 0 &&
      note.collaborators.length === 0
    );
  }, [isNewNote, note]);

  const handleClose = useCallback(() => {
    richEditorRef.current?.blur();
    Keyboard.dismiss();
    flushDraft();
    setNavDrawerOpen(false);
    onClose(note.id, computeIsEmptyUntouchedNew());
  }, [computeIsEmptyUntouchedNew, flushDraft, note.id, onClose]);

  const handleCloseToAll = useCallback(() => {
    richEditorRef.current?.blur();
    Keyboard.dismiss();
    flushDraft();
    setNavDrawerOpen(false);
    const isEmpty = computeIsEmptyUntouchedNew();
    if (onCloseToAllNotes) {
      onCloseToAllNotes(note.id, isEmpty);
    } else {
      onClose(note.id, isEmpty);
    }
  }, [computeIsEmptyUntouchedNew, flushDraft, note.id, onClose, onCloseToAllNotes]);

  const openNavDrawer = useCallback(() => {
    richEditorRef.current?.blur();
    Keyboard.dismiss();
    flushDraft();
    setActivePopover('none');
    void Haptics.selectionAsync();
    setNavDrawerOpen(true);
  }, [flushDraft]);

  const handleNavigateFromDrawer = useCallback(
    (routeName: string) => {
      if (routeName === 'notes') {
        handleCloseToAll();
        return;
      }
      richEditorRef.current?.blur();
      Keyboard.dismiss();
      flushDraft();
      setNavDrawerOpen(false);
      onNavigateToTab?.(routeName);
    },
    [flushDraft, handleCloseToAll, onNavigateToTab]
  );

  const openNavDrawerRef = useRef(openNavDrawer);
  openNavDrawerRef.current = openNavDrawer;
  const swipeUpTriggeredRef = useRef(false);

  const bottomNavSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY([-12, 12])
        .failOffsetX([-24, 24])
        .onBegin(() => {
          swipeUpTriggeredRef.current = false;
        })
        .onUpdate((e) => {
          if (swipeUpTriggeredRef.current) return;
          if (e.translationY < -20 || e.velocityY < -350) {
            swipeUpTriggeredRef.current = true;
            openNavDrawerRef.current();
          }
        })
        .onEnd((e) => {
          if (!swipeUpTriggeredRef.current && (e.translationY < -18 || e.velocityY < -300)) {
            swipeUpTriggeredRef.current = true;
            openNavDrawerRef.current();
          }
        }),
    []
  );

  const surface = useMemo(() => {
    return resolveNoteColorSurface(note.color, {
      isDark,
      surfaceStyle: preferences.surfaceStyle,
      cardColor: colors.card,
      borderColor: colors.border,
    });
  }, [note.color, isDark, preferences.surfaceStyle, colors.card, colors.border]);

  // Android hardware back button closes nav drawer -> popover -> editor in order
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navDrawerOpen) {
        setNavDrawerOpen(false);
        return true;
      }
      if (activePopover !== 'none') {
        setActivePopover('none');
        return true;
      }
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [activePopover, handleClose, navDrawerOpen]);

  const owner = isNoteOwner(note);
  const editable = canEditNote(note);
  const isTrashed = note.status === 'trashed';
  const isArchived = note.status === 'archived';
  const isChecklist = note.mode === 'checklist';
  const collaborative = isNoteCollaborative(note);
  const collabCount = note.collaborators.length + (owner ? 0 : 1);

  const noteLabels = labels.filter((l) => note.labelIds.includes(l.id));
  const editedTimeLabel = new Date(note.updatedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <Portal name="notes-editor-overlay">
      <Animated.View
        entering={Platform.OS === 'web' ? FadeIn.duration(160) : SlideInDown.duration(220)}
        style={[StyleSheet.absoluteFill, { backgroundColor: surface.bg }]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{
            flex: 1,
            backgroundColor: surface.bg,
            paddingTop: Math.max(insets.top, 8),
          }}
        >
          {/* Top Action Bar */}
          <View
            style={{ borderBottomColor: surface.border }}
            className="flex-row items-center justify-between border-b px-2.5 py-2"
          >
            <Pressable
              onPress={handleClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back to Lists and Notes"
              className="h-10 w-10 items-center justify-center rounded-xl active:opacity-70"
            >
              <ArrowLeft size={21} color={colors.foreground} />
            </Pressable>

            <View className="flex-row items-center gap-0.5">
              {/* Pin / Unpin (Personal) */}
              {!isTrashed ? (
                <Pressable
                  onPress={() => {
                    const wasPinned = note.isPinned;
                    const wasArchived = note.status === 'archived';
                    void Haptics.selectionAsync();
                    toggleNotePin(note.id);
                    onNotify?.(
                      wasPinned
                        ? 'Note unpinned'
                        : wasArchived
                          ? 'Note pinned & unarchived'
                          : 'Note pinned',
                      {
                        actionLabel: 'Undo',
                        onAction: () => {
                          if (!wasPinned && wasArchived) {
                            toggleNoteArchive(note.id);
                          } else {
                            toggleNotePin(note.id);
                          }
                        },
                      }
                    );
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={note.isPinned ? 'Unpin note' : 'Pin note'}
                  className="h-10 w-10 items-center justify-center rounded-xl active:opacity-70"
                >
                  <Pin
                    size={19}
                    color={note.isPinned ? colors.brandText : colors.foreground}
                    fill={note.isPinned ? colors.brandText : 'transparent'}
                  />
                </Pressable>
              ) : null}

              {/* Collaborators */}
              {!isTrashed ? (
                <Pressable
                  onPress={() => {
                    flushDraft();
                    void Haptics.selectionAsync();
                    onOpenCollaborators(note);
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Manage collaborators"
                  className="h-10 flex-row items-center justify-center gap-1 rounded-xl px-2 active:opacity-70"
                >
                  <UserPlus size={19} color={colors.foreground} />
                  {collabCount > 0 ? (
                    <View
                      style={{ backgroundColor: colors.primary }}
                      className="h-4 min-w-[16px] items-center justify-center rounded-full px-1"
                    >
                      <Text
                        style={{ color: colors.primaryForeground }}
                        className="text-[10px] font-bold leading-none"
                      >
                        {collabCount}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}

              {/* Share Copy */}
              {!isTrashed ? (
                <Pressable
                  onPress={() => {
                    flushDraft();
                    void Haptics.selectionAsync();
                    onOpenShareCopy(note);
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Share a copy"
                  className="h-10 w-10 items-center justify-center rounded-xl active:opacity-70"
                >
                  <Share2 size={18} color={colors.foreground} />
                </Pressable>
              ) : null}

              {/* Archive / Unarchive (Personal) */}
              {!isTrashed ? (
                <Pressable
                  onPress={() => {
                    const wasArchived = isArchived;
                    const wasPinned = note.isPinned;
                    richEditorRef.current?.blur();
                    Keyboard.dismiss();
                    flushDraft();
                    void Haptics.selectionAsync();
                    toggleNoteArchive(note.id);
                    onNotify?.(wasArchived ? 'Note unarchived' : 'Note archived', {
                      tone: 'success',
                      actionLabel: 'Undo',
                      onAction: () => {
                        if (!wasArchived && wasPinned) {
                          toggleNotePin(note.id);
                        } else {
                          toggleNoteArchive(note.id);
                        }
                      },
                    });
                    onClose(note.id, false);
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={isArchived ? 'Unarchive note' : 'Archive note'}
                  className="h-10 w-10 items-center justify-center rounded-xl active:opacity-70"
                >
                  {isArchived ? (
                    <ArchiveRestore size={19} color={colors.brandText} />
                  ) : (
                    <Archive size={18} color={colors.foreground} />
                  )}
                </Pressable>
              ) : null}

              {/* Move to Trash (Owner) or Leave Shared Note (Collaborator) */}
              <Pressable
                onPress={() => {
                  richEditorRef.current?.blur();
                  Keyboard.dismiss();
                  flushDraft();
                  void Haptics.selectionAsync();
                  onRequestDeleteOrLeave(note);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={owner ? 'Move to Trash' : 'Leave shared note'}
                className="h-10 w-10 items-center justify-center rounded-xl active:opacity-70"
              >
                {owner ? (
                  <Trash2 size={19} color="#ef4444" />
                ) : (
                  <LogOut size={19} color="#ef4444" />
                )}
              </Pressable>
            </View>
          </View>

          {/* Optional Live Collaboration Presence Bar (Step 7 slot) */}
          {!isTrashed && presenceBarSlot ? presenceBarSlot : null}

          {/* View-Only Banner */}
          {!isTrashed && note.myRole === 'viewer' ? (
            <View
              style={{ borderBottomColor: surface.border }}
              className="flex-row items-center gap-2 border-b bg-secondary/70 px-4 py-2"
            >
              <Eye size={14} color={colors.mutedForeground} />
              <Text className="flex-1 text-xs text-muted-foreground">
                View-only access • Live updates sync automatically
              </Text>
            </View>
          ) : null}

          {/* Trashed Read-Only Notice */}
          {isTrashed ? (
            <View
              style={{ borderBottomColor: surface.border }}
              className="flex-row items-center justify-between gap-2 border-b bg-destructive/10 px-4 py-2.5"
            >
              <Text className="text-xs text-foreground">In Trash (read-only)</Text>
              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() => {
                    restoreNoteFromTrash(note.id);
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    onNotify?.('Note restored', { tone: 'success' });
                  }}
                  hitSlop={8}
                  className="flex-row items-center gap-1 rounded-lg bg-primary px-3 py-2 active:opacity-80"
                >
                  <RotateCcw size={12} color={colors.primaryForeground} />
                  <Text className="text-xs text-primary-foreground">Restore</Text>
                </Pressable>
                <Pressable
                  onPress={() => onRequestDeleteOrLeave(note)}
                  hitSlop={8}
                  className="rounded-lg bg-destructive px-3 py-2 active:opacity-80"
                >
                  <Text className="text-xs text-white">Delete forever</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Main Scrollable Editor Body */}
          <ScrollView
            ref={scrollViewRef}
            className="flex-1"
            scrollEnabled={!isDraggingChecklist}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollYRef.current = e.nativeEvent.contentOffset.y;
            }}
            onLayout={(e) => {
              const prevHeight = scrollViewportHeightRef.current;
              const nextHeight = e.nativeEvent.layout.height;
              scrollViewportHeightRef.current = nextHeight;
              if (
                prevHeight > 0 &&
                nextHeight < prevHeight - 40 &&
                focusedChecklistRowRef.current
              ) {
                requestAnimationFrame(() => {
                  ensureFocusedRowVisible();
                });
              }
            }}
            contentContainerClassName="px-4 py-3 gap-3"
          >
            {/* Title Input */}
            <TextInput
              value={draftTitle}
              editable={editable}
              onFocus={handleTitleFocus}
              onBlur={handleTitleBlur}
              onChangeText={handleTitleChange}
              placeholder="Title"
              placeholderTextColor={colors.mutedForeground}
              style={{ color: colors.foreground }}
              multiline
              className="text-xl font-bold leading-7"
            />

            {/* Content Area: Option A Offline WebView WYSIWYG vs. Keep Checklist */}
            {isChecklist ? (
              <View
                onLayout={(e) => {
                  checklistOffsetYRef.current = e.nativeEvent.layout.y;
                }}
              >
                <NoteChecklistEditor
                  key={note.id}
                  items={draftChecklist}
                  editable={editable}
                  onChangeItems={handleChecklistChange}
                  onDragStateChange={handleChecklistDragStateChange}
                  onRowFocus={handleChecklistRowFocus}
                  onRowBlur={handleChecklistRowBlur}
                />
              </View>
            ) : (
              <NoteRichTextEditor
                key={note.id}
                ref={richEditorRef}
                noteId={note.id}
                blocks={draftTextDoc}
                externalSyncKey={externalSyncKey}
                editable={editable}
                textColor={colors.foreground}
                mutedColor={colors.mutedForeground}
                backgroundColor={surface.bg}
                accentColor={colors.primary}
                onChangeBlocks={handleBlocksChange}
                onSelectionChange={setSelectionState}
              />
            )}

            {/* Collaborator Avatars Strip */}
            {collaborative && canSyncCloud ? (
              <Pressable
                onPress={() => {
                  flushDraft();
                  onOpenCollaborators(note);
                }}
                className="flex-row flex-wrap items-center gap-1.5 pt-2 active:opacity-80"
              >
                {!owner ? (
                  <View
                    style={{ borderColor: surface.border }}
                    className="flex-row items-center gap-1.5 rounded-full border bg-background/70 px-2.5 py-1"
                  >
                    <View
                      style={{
                        backgroundColor: getAvatarColorForKey(note.ownerId ?? note.ownerName),
                      }}
                      className="h-4 w-4 items-center justify-center overflow-hidden rounded-full"
                    >
                      {note.ownerAvatarUrl ? (
                        <Image
                          source={{ uri: note.ownerAvatarUrl }}
                          style={{ width: 16, height: 16 }}
                          contentFit="cover"
                        />
                      ) : (
                        <Text className="text-[8px] font-bold text-white">
                          {getCollaboratorInitials(note.ownerName)}
                        </Text>
                      )}
                    </View>
                    <Text className="text-[11px] text-foreground">
                      {note.ownerName} (Owner)
                    </Text>
                  </View>
                ) : null}

                {note.collaborators.map((collab) => (
                  <View
                    key={collab.userId}
                    style={{ borderColor: surface.border }}
                    className={`flex-row items-center gap-1.5 rounded-full border bg-background/70 px-2.5 py-1 ${
                      collab.inviteStatus === 'pending' ? 'opacity-65' : ''
                    }`}
                  >
                    <View
                      style={{ backgroundColor: getAvatarColorForKey(collab.userId) }}
                      className="h-4 w-4 items-center justify-center overflow-hidden rounded-full"
                    >
                      {collab.avatarUrl ? (
                        <Image
                          source={{ uri: collab.avatarUrl }}
                          style={{ width: 16, height: 16 }}
                          contentFit="cover"
                        />
                      ) : (
                        <Text className="text-[8px] font-bold text-white">
                          {getCollaboratorInitials(collab.displayName || collab.email)}
                        </Text>
                      )}
                    </View>
                    <Text className="text-[11px] text-foreground">
                      {collab.displayName || collab.email}
                      {collab.inviteStatus === 'pending' ? ' (Pending)' : ''}
                    </Text>
                  </View>
                ))}
              </Pressable>
            ) : null}

            {/* Personal Labels Row */}
            {noteLabels.length > 0 ? (
              <Pressable
                onPress={() =>
                  setActivePopover((prev) => (prev === 'labels' ? 'none' : 'labels'))
                }
                className="flex-row flex-wrap items-center gap-1.5 pt-1"
              >
                {noteLabels.map((label) => (
                  <View
                    key={label.id}
                    style={{ borderColor: surface.border }}
                    className="rounded-full border bg-background/55 px-2.5 py-1"
                  >
                    <Text className="text-xs text-foreground">{label.name}</Text>
                  </View>
                ))}
              </Pressable>
            ) : null}

            <Text className="pt-1 text-[11px] text-muted-foreground">
              Edited {editedTimeLabel}
            </Text>
          </ScrollView>

          {/* Rich Text Formatting Toolbar (Text Mode + Editable Only) */}
          {!isChecklist && editable ? (
            <View className="flex-row items-center justify-between border-t border-border/70 bg-secondary/60 px-3 py-2">
              <View className="flex-row items-center gap-1.5">
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    richEditorRef.current?.toggleBold();
                  }}
                  accessibilityLabel="Toggle Bold"
                  className={`h-8 w-8 items-center justify-center rounded-lg border ${
                    selectionState.bold
                      ? 'border-primary bg-primary'
                      : 'border-border bg-card'
                  }`}
                >
                  <Text
                    className={`text-sm font-extrabold ${
                      selectionState.bold ? 'text-primary-foreground' : 'text-foreground'
                    }`}
                  >
                    B
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    richEditorRef.current?.toggleItalic();
                  }}
                  accessibilityLabel="Toggle Italic"
                  className={`h-8 w-8 items-center justify-center rounded-lg border ${
                    selectionState.italic
                      ? 'border-primary bg-primary'
                      : 'border-border bg-card'
                  }`}
                >
                  <Text
                    className={`text-sm font-bold italic ${
                      selectionState.italic ? 'text-primary-foreground' : 'text-foreground'
                    }`}
                  >
                    I
                  </Text>
                </Pressable>

                <View className="mx-1 h-5 w-px bg-border" />

                {TEXT_SIZE_OPTIONS.map((opt) => {
                  const active = selectionState.size === opt.size;
                  return (
                    <Pressable
                      key={opt.size}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        richEditorRef.current?.setBlockSize(opt.size);
                      }}
                      className={`h-8 items-center justify-center rounded-lg border px-2.5 ${
                        active ? 'border-primary bg-primary' : 'border-border bg-card'
                      }`}
                    >
                      <Text
                        className={`text-xs ${
                          active ? 'text-primary-foreground' : 'text-foreground'
                        }`}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Color Palette Popover */}
          {activePopover === 'color' && editable ? (
            <NoteColorPicker
              selectedColor={note.color}
              onSelectColor={(nextColor) => setNoteColor(note.id, nextColor)}
            />
          ) : null}

          {/* Personal Labels Picker Popover */}
          {activePopover === 'labels' && !isTrashed ? (
            <View className="max-h-52 border-t border-border/70 bg-card px-4 py-3">
              <View className="mb-2 flex-row items-center justify-between">
                <Text className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Personal Labels
                </Text>
                <Pressable
                  onPress={() => {
                    setActivePopover('none');
                    onOpenLabelManager();
                  }}
                  className="flex-row items-center gap-1 active:opacity-70"
                >
                  <Plus size={12} color={colors.brandText} />
                  <Text className="text-xs text-brand-text">Manage</Text>
                </Pressable>
              </View>
              <ScrollView contentContainerClassName="gap-1.5 pb-1">
                {labels.length === 0 ? (
                  <Text className="py-2 text-xs text-muted-foreground">
                    No labels yet. Tap Manage to create your first label.
                  </Text>
                ) : (
                  labels.map((label) => {
                    const checked = note.labelIds.includes(label.id);
                    return (
                      <Pressable
                        key={label.id}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          toggleNoteLabel(note.id, label.id);
                        }}
                        className="flex-row items-center justify-between rounded-xl px-2 py-2 active:bg-secondary/60"
                      >
                        <View className="flex-row items-center gap-2">
                          <Tag size={14} color={colors.mutedForeground} />
                          <Text className="text-sm text-foreground">{label.name}</Text>
                        </View>
                        <View
                          style={
                            checked
                              ? { backgroundColor: colors.primary, borderColor: colors.primary }
                              : { borderColor: colors.mutedForeground }
                          }
                          className="h-5 w-5 items-center justify-center rounded border"
                        >
                          {checked ? (
                            <Check size={13} color={colors.primaryForeground} strokeWidth={3} />
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </View>
          ) : null}

          {/* Bottom Editor Action Bar + Slide-Up Navigation Handle */}
          <View
            style={{
              borderTopColor: colors.border,
              backgroundColor: colors.card,
              paddingBottom: isKeyboardVisible ? 8 : Math.max(insets.bottom, 12) + 6,
            }}
            className="border-t"
          >
            <View className="flex-row items-center justify-between px-3.5 py-2.5">
              <View className="flex-row items-center gap-2">
                <Pressable
                  disabled={!editable}
                  onPress={handleToggleMode}
                  className={`flex-row items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-2 ${
                    editable ? 'active:opacity-75' : 'opacity-45'
                  }`}
                >
                  {isChecklist ? (
                    <FileText size={15} color={colors.foreground} />
                  ) : (
                    <CheckSquare size={15} color={colors.foreground} />
                  )}
                  <Text className="text-xs text-foreground">
                    {isChecklist ? 'Text Mode' : 'Checkboxes'}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={!editable}
                  onPress={() => {
                    Keyboard.dismiss();
                    richEditorRef.current?.blur();
                    void Haptics.selectionAsync();
                    setActivePopover((prev) => (prev === 'color' ? 'none' : 'color'));
                  }}
                  accessibilityLabel="Note color"
                  className={`h-9 w-9 items-center justify-center rounded-xl border ${
                    activePopover === 'color'
                      ? 'border-primary bg-primary/15'
                      : 'border-border bg-secondary'
                  } ${editable ? 'active:opacity-75' : 'opacity-45'}`}
                >
                  <Palette
                    size={17}
                    color={activePopover === 'color' ? colors.brandText : colors.foreground}
                  />
                </Pressable>

                <Pressable
                  disabled={isTrashed}
                  onPress={() => {
                    Keyboard.dismiss();
                    richEditorRef.current?.blur();
                    void Haptics.selectionAsync();
                    setActivePopover((prev) => (prev === 'labels' ? 'none' : 'labels'));
                  }}
                  accessibilityLabel="Personal labels"
                  className={`h-9 w-9 items-center justify-center rounded-xl border ${
                    activePopover === 'labels'
                      ? 'border-primary bg-primary/15'
                      : 'border-border bg-secondary'
                  } ${!isTrashed ? 'active:opacity-75' : 'opacity-45'}`}
                >
                  <Tag
                    size={16}
                    color={activePopover === 'labels' ? colors.brandText : colors.foreground}
                  />
                </Pressable>
              </View>

              <Button size="sm" onPress={handleClose} className="h-9 rounded-xl px-4">
                <Text>Done</Text>
              </Button>
            </View>

            {/* Subtle Swipe-Up Navigation Handle (auto-hidden when keyboard is open) */}
            {!isKeyboardVisible && onNavigateToTab ? (
              <GestureDetector gesture={bottomNavSwipeGesture}>
                <Pressable
                  onPress={openNavDrawer}
                  accessibilityRole="button"
                  accessibilityLabel="Swipe up for navigation"
                  hitSlop={{ top: 6, bottom: 12, left: 24, right: 24 }}
                  style={{ borderTopColor: colors.border }}
                  className="mb-1.5 w-full items-center justify-center border-t px-4 pb-3 pt-2.5 active:opacity-75"
                >
                  <View
                    style={{ backgroundColor: colors.border }}
                    className="mb-1.5 h-1 w-10 rounded-full"
                  />
                  <View className="flex-row items-center justify-center gap-2 px-2 py-0.5">
                    <Text
                      style={{ color: colors.mutedForeground }}
                      className="text-[11px] leading-4"
                    >
                      Swipe up for navigation
                    </Text>
                    <View className="rounded bg-primary/15 px-2 py-0.5">
                      <Text className="text-[10px] leading-3 text-brand-text">
                        Tabs &amp; More
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </GestureDetector>
            ) : null}
          </View>
        </KeyboardAvoidingView>

        {/* Slide-Up Bottom Navigation & More Features Overlay */}
        <EditorNavDrawer
          open={navDrawerOpen}
          noteTitle={draftTitle}
          onClose={() => setNavDrawerOpen(false)}
          onNavigatePrimary={(routeName) => handleNavigateFromDrawer(routeName)}
          onNavigateOverflow={(destination) => handleNavigateFromDrawer(destination.routeName)}
        />
      </Animated.View>
    </Portal>
  );
}

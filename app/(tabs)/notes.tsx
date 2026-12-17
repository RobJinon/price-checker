import * as Haptics from 'expo-haptics';
import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackupImportExportDialog } from '@/components/notes/backup-import-export-dialog';
import { CollabInviteJoinDialog } from '@/components/notes/collab-invite-join-dialog';
import { CollaboratorsDialog } from '@/components/notes/collaborators-dialog';
import { ImportByCodeDialog } from '@/components/notes/import-by-code-dialog';
import { LabelManagerDialog } from '@/components/notes/label-manager-dialog';
import { NoteActionsSheet } from '@/components/notes/note-actions-sheet';
import { NoteEditorDialog } from '@/components/notes/note-editor-dialog';
import { NotePresenceBar } from '@/components/notes/note-presence-bar';
import { NotesFab } from '@/components/notes/notes-fab';
import { NotesFilterBar } from '@/components/notes/notes-filter-bar';
import { NotesHeader } from '@/components/notes/notes-header';
import { NotesMasonryList } from '@/components/notes/notes-masonry-list';
import { NotesSidebarDrawer } from '@/components/notes/notes-sidebar-drawer';
import {
  NotesToast,
  type NotesToastPayload,
  type NotesToastTone,
} from '@/components/notes/notes-toast';
import { PendingInvitesView } from '@/components/notes/pending-invites-view';
import { ShareNoteDialog } from '@/components/notes/share-note-dialog';
import { SharedNoteImportDialog } from '@/components/notes/shared-note-import-dialog';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useAuth } from '@/context/auth-context';
import { useNotes } from '@/context/notes-context';
import { NoteItem, NoteMode, NotesNavView, ParsedNotesLink } from '@/data/notes-types';
import {
  filterNotes,
  isNoteCollaborative,
  isNoteOwner,
  sortNotes,
} from '@/lib/notes-helpers';

export default function NotesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string; noteId?: string }>();
  const { openAuthPrompt } = useAuth();
  const { showAlert, showConfirm } = useAlertDialog();
  const {
    notes,
    labels,
    pendingInvites,
    pendingInvitesCount,
    preferences,
    isOnline,
    isSyncing,
    canSyncCloud,
    pendingOpsCount,
    lastSyncedAt,
    resetToAllRequestId,
    setLayout,
    setSortBy,
    setActiveOpenNoteId,
    createNote,
    toggleNotePin,
    toggleNoteArchive,
    toggleNoteLabel,
    setNoteColor,
    reorderNotes,
    moveNoteToTrash,
    restoreNoteFromTrash,
    deleteNoteForever,
    emptyTrash,
    toggleChecklistItemById,
    syncNow,
    refreshPendingInvites,
    leaveSharedNote,
    respondToPendingInvite,
  } = useNotes();

  const [isTabFocused, setIsTabFocused] = useState(true);
  const [navView, setNavView] = useState<NotesNavView>('all');
  const [quickLabelId, setQuickLabelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [labelManagerOpen, setLabelManagerOpen] = useState(false);
  const [focusCreateLabel, setFocusCreateLabel] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [isEditingNewNote, setIsEditingNewNote] = useState(false);
  const [actionSheetNoteId, setActionSheetNoteId] = useState<string | null>(null);
  const [collaboratorsNoteId, setCollaboratorsNoteId] = useState<string | null>(null);
  const [shareNoteId, setShareNoteId] = useState<string | null>(null);
  const [importByCodeOpen, setImportByCodeOpen] = useState(false);
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [pendingCodeLink, setPendingCodeLink] = useState<ParsedNotesLink>(null);
  const [toast, setToast] = useState<NotesToastPayload | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const editingNoteIdRef = useRef<string | null>(editingNoteId);
  editingNoteIdRef.current = editingNoteId;
  const navViewRef = useRef<NotesNavView>(navView);
  navViewRef.current = navView;
  const searchQueryRef = useRef<string>(searchQuery);
  searchQueryRef.current = searchQuery;

  // Keep global activeOpenNoteId synced so ExpandableTabBar can show the "Open" indicator on other tabs
  useEffect(() => {
    setActiveOpenNoteId(editingNoteId);
  }, [editingNoteId, setActiveOpenNoteId]);

  useEffect(() => {
    return () => {
      setActiveOpenNoteId(null);
    };
  }, [setActiveOpenNoteId]);

  // Option 1 Smart Reset + Active Open Note preservation across tab switches
  useFocusEffect(
    useCallback(() => {
      setIsTabFocused(true);
      return () => {
        setIsTabFocused(false);
        setDrawerOpen(false);
        setActionSheetNoteId(null);

        // If a note/list is currently open, preserve it so returning resumes it directly.
        // Otherwise reset out of secondary utility views (Trash/Archive/Invites) and clear Search,
        // while keeping active Label or Shared working views intact.
        if (!editingNoteIdRef.current) {
          const currentView = navViewRef.current;
          if (
            currentView === 'trash' ||
            currentView === 'archive' ||
            currentView === 'invites'
          ) {
            setNavView('all');
            setQuickLabelId('all');
          }
          if (searchQueryRef.current.trim().length > 0) {
            setSearchQuery('');
          }
        }
      };
    }, [])
  );

  // Tapping Lists & Notes while already on the tab resets to All Lists & Notes
  const lastResetRequestRef = useRef(resetToAllRequestId);
  useEffect(() => {
    if (resetToAllRequestId === lastResetRequestRef.current) return;
    lastResetRequestRef.current = resetToAllRequestId;
    setEditingNoteId(null);
    setIsEditingNewNote(false);
    setDrawerOpen(false);
    setActionSheetNoteId(null);
    setNavView('all');
    setQuickLabelId('all');
    setSearchQuery('');
  }, [resetToAllRequestId]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      options?: {
        tone?: NotesToastTone;
        actionLabel?: string;
        onAction?: () => void;
        durationMs?: number;
      }
    ) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      const nextToast: NotesToastPayload = {
        id: Date.now() + Math.random(),
        message,
        tone: options?.tone ?? 'default',
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      };
      setToast(nextToast);
      const duration = options?.durationMs ?? (options?.actionLabel ? 3800 : 2500);
      toastTimerRef.current = setTimeout(() => {
        setToast((current) => (current?.id === nextToast.id ? null : current));
        toastTimerRef.current = null;
      }, duration);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const editingNote = useMemo(
    () => (editingNoteId ? notes.find((n) => n.id === editingNoteId) ?? null : null),
    [editingNoteId, notes]
  );

  const actionSheetNote = useMemo(
    () => (actionSheetNoteId ? notes.find((n) => n.id === actionSheetNoteId) ?? null : null),
    [actionSheetNoteId, notes]
  );

  const collaboratorsNote = useMemo(
    () => (collaboratorsNoteId ? notes.find((n) => n.id === collaboratorsNoteId) ?? null : null),
    [collaboratorsNoteId, notes]
  );

  const shareNote = useMemo(
    () => (shareNoteId ? notes.find((n) => n.id === shareNoteId) ?? null : null),
    [shareNoteId, notes]
  );

  // Deep-link handling from push notifications (/(tabs)/notes?view=invites) & Main Scanner QR imports
  useEffect(() => {
    let handled = false;
    if (params.view === 'invites') {
      setEditingNoteId(null);
      setIsEditingNewNote(false);
      setNavView('invites');
      setQuickLabelId('all');
      void refreshPendingInvites();
      handled = true;
    } else if (params.view === 'shared') {
      setNavView('shared');
      setQuickLabelId('all');
      handled = true;
    }
    if (typeof params.noteId === 'string' && params.noteId.trim()) {
      setIsEditingNewNote(false);
      setEditingNoteId(params.noteId.trim());
      handled = true;
    }
    if (handled) {
      router.setParams({ view: undefined, noteId: undefined });
    }
  }, [params.view, params.noteId, refreshPendingInvites, router]);

  const activeLabel = useMemo(() => {
    if (!navView.startsWith('label:')) return null;
    const id = navView.slice(6);
    return labels.find((l) => l.id === id) ?? null;
  }, [navView, labels]);

  const filteredAndSortedNotes = useMemo(() => {
    const filtered = filterNotes(notes, {
      navView,
      quickLabelId,
      searchQuery,
      labels,
    });
    return sortNotes(filtered, preferences.sortBy);
  }, [notes, navView, quickLabelId, searchQuery, labels, preferences.sortBy]);

  const hasSharedNotes = useMemo(
    () => notes.some((n) => n.status === 'active' && isNoteCollaborative(n)),
    [notes]
  );

  const trashedCount = useMemo(
    () => notes.filter((n) => n.status === 'trashed').length,
    [notes]
  );

  const headerMeta = useMemo(() => {
    if (navView === 'invites') {
      return {
        eyebrow: `Collaboration • ${pendingInvitesCount} pending`,
        title: 'Pending Invites',
      };
    }
    if (navView === 'shared') {
      return {
        eyebrow: `Live Collab • ${filteredAndSortedNotes.length} items`,
        title: 'Shared & Live Collab',
      };
    }
    if (navView === 'archive') {
      return {
        eyebrow: `Archive • ${filteredAndSortedNotes.length} items`,
        title: 'Archived Notes',
      };
    }
    if (navView === 'trash') {
      return {
        eyebrow: `Trash • ${trashedCount} items`,
        title: 'Trash',
      };
    }
    if (activeLabel) {
      return {
        eyebrow: `Label • ${filteredAndSortedNotes.length} items`,
        title: activeLabel.name,
      };
    }
    return {
      eyebrow: `Lists & Notes • ${filteredAndSortedNotes.length} items`,
      title: 'All Lists & Notes',
    };
  }, [navView, pendingInvitesCount, filteredAndSortedNotes.length, trashedCount, activeLabel]);

  const handleManualSync = useCallback(() => {
    if (!canSyncCloud) {
      openAuthPrompt('sync & share your lists across devices');
      return;
    }
    if (!isOnline) {
      showToast('Offline — changes stay saved locally');
      return;
    }
    void syncNow().then((ok) => {
      if (ok) {
        showToast('Lists & Notes synced', { tone: 'success' });
      }
    });
  }, [canSyncCloud, isOnline, openAuthPrompt, showToast, syncNow]);

  const handleRequestDeleteOrLeave = useCallback(
    (note: NoteItem) => {
      const displayTitle = note.title.trim() ? `"${note.title.trim()}"` : 'this note';

      if (!isNoteOwner(note)) {
        showConfirm({
          title: 'Leave shared note?',
          description: `You will lose access to ${displayTitle} owned by ${note.ownerName} unless they invite you again.`,
          confirmLabel: 'Leave',
          destructive: true,
          onConfirm: async () => {
            try {
              await leaveSharedNote(note.id);
              if (editingNoteId === note.id) {
                setEditingNoteId(null);
                setIsEditingNewNote(false);
              }
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              showToast('Left shared note', { tone: 'destructive' });
            } catch (error) {
              showAlert({
                title: 'Could Not Leave Note',
                description:
                  error instanceof Error ? error.message : 'Please try again when online.',
                destructive: true,
              });
            }
          },
        });
        return;
      }

      if (note.status === 'trashed') {
        showConfirm({
          title: 'Delete permanently?',
          description: `${displayTitle} will be permanently deleted and cannot be recovered.`,
          confirmLabel: 'Delete forever',
          destructive: true,
          onConfirm: () => {
            deleteNoteForever(note.id);
            if (editingNoteId === note.id) {
              setEditingNoteId(null);
              setIsEditingNewNote(false);
            }
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            showToast('Note deleted permanently', { tone: 'destructive' });
          },
        });
        return;
      }

      const wasArchived = note.status === 'archived';
      const wasPinned = note.isPinned;
      const collabWarning = isNoteCollaborative(note)
        ? ' This note is shared with collaborators — moving it to Trash removes it for everyone and deletes it after 30 days.'
        : ' You can restore it from Trash within 30 days.';

      showConfirm({
        title: 'Move to Trash?',
        description: `Move ${displayTitle} to Trash?${collabWarning}`,
        confirmLabel: 'Move to Trash',
        destructive: true,
        onConfirm: () => {
          moveNoteToTrash(note.id);
          if (editingNoteId === note.id) {
            setEditingNoteId(null);
            setIsEditingNewNote(false);
          }
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showToast('Note moved to Trash', {
            tone: 'destructive',
            actionLabel: 'Undo',
            onAction: () => {
              restoreNoteFromTrash(note.id);
              if (wasArchived) {
                toggleNoteArchive(note.id);
                showToast('Restored to Archive', { tone: 'success' });
              } else if (wasPinned) {
                toggleNotePin(note.id);
                showToast('Note restored & pinned', { tone: 'success' });
              } else {
                showToast('Note restored', { tone: 'success' });
              }
            },
          });
        },
      });
    },
    [
      deleteNoteForever,
      editingNoteId,
      leaveSharedNote,
      moveNoteToTrash,
      restoreNoteFromTrash,
      showAlert,
      showConfirm,
      showToast,
      toggleNoteArchive,
      toggleNotePin,
    ]
  );

  const handleEmptyTrash = useCallback(() => {
    if (trashedCount === 0) return;
    showConfirm({
      title: 'Empty Trash?',
      description: `Permanently delete ${trashedCount} trashed note${trashedCount === 1 ? '' : 's'}? This action cannot be undone.`,
      confirmLabel: 'Empty Trash',
      destructive: true,
      onConfirm: () => {
        emptyTrash();
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast('Trash emptied', { tone: 'destructive' });
      },
    });
  }, [emptyTrash, showConfirm, showToast, trashedCount]);

  const handleCreateNote = useCallback(
    (mode: NoteMode) => {
      const preLabels = navView.startsWith('label:')
        ? [navView.slice(6)]
        : quickLabelId !== 'all' && quickLabelId !== 'shared'
          ? [quickLabelId]
          : [];
      const created = createNote(mode, {
        title: '',
        labelIds: preLabels,
      });
      setIsEditingNewNote(true);
      setEditingNoteId(created.id);
      if (navView === 'archive' || navView === 'trash' || navView === 'invites') {
        setNavView('all');
      }
    },
    [createNote, navView, quickLabelId]
  );

  const handleOpenNote = useCallback((note: NoteItem) => {
    setIsEditingNewNote(false);
    setEditingNoteId(note.id);
  }, []);

  const handleLongPressNote = useCallback((note: NoteItem) => {
    setActionSheetNoteId(note.id);
  }, []);

  const handleReorderNotes = useCallback(
    (orderedIds: string[]) => {
      const { switchedToDefaultSort } = reorderNotes(orderedIds);
      if (switchedToDefaultSort) {
        showToast('Switched to Custom order');
      }
    },
    [reorderNotes, showToast]
  );

  const handleTogglePinWithUndo = useCallback(
    (note: NoteItem) => {
      const wasPinned = note.isPinned;
      const wasArchived = note.status === 'archived';
      toggleNotePin(note.id);
      showToast(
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
    },
    [showToast, toggleNoteArchive, toggleNotePin]
  );

  const handleToggleArchiveWithUndo = useCallback(
    (note: NoteItem) => {
      const wasArchived = note.status === 'archived';
      const wasPinned = note.isPinned;
      toggleNoteArchive(note.id);
      showToast(wasArchived ? 'Note unarchived' : 'Note archived', {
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
    },
    [showToast, toggleNoteArchive, toggleNotePin]
  );

  const handleRestoreNoteWithUndo = useCallback(
    (note: NoteItem) => {
      restoreNoteFromTrash(note.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Note restored', {
        tone: 'success',
        actionLabel: 'Undo',
        onAction: () => moveNoteToTrash(note.id),
      });
    },
    [moveNoteToTrash, restoreNoteFromTrash, showToast]
  );

  const handleCloseEditor = useCallback(
    (closedNoteId: string, wasEmptyNewNote: boolean) => {
      setEditingNoteId(null);
      setIsEditingNewNote(false);
      if (wasEmptyNewNote) {
        deleteNoteForever(closedNoteId);
      }
    },
    [deleteNoteForever]
  );

  const handleCloseEditorToAll = useCallback(
    (closedNoteId: string, wasEmptyNewNote: boolean) => {
      setEditingNoteId(null);
      setIsEditingNewNote(false);
      setNavView('all');
      setQuickLabelId('all');
      setSearchQuery('');
      if (wasEmptyNewNote) {
        deleteNoteForever(closedNoteId);
      }
    },
    [deleteNoteForever]
  );

  const handleNavigateToTab = useCallback(
    (routeName: string) => {
      const target = routeName === 'index' ? '/(tabs)' : `/(tabs)/${routeName}`;
      router.navigate(target as unknown as Href);
    },
    [router]
  );

  const handleOpenCollaborators = useCallback(
    (note: NoteItem) => {
      if (!canSyncCloud) {
        openAuthPrompt('collaborate live with other approved users');
        return;
      }
      setCollaboratorsNoteId(note.id);
    },
    [canSyncCloud, openAuthPrompt]
  );

  const handleOpenShareCopy = useCallback((note: NoteItem) => {
    setShareNoteId(note.id);
  }, []);

  const handleOpenScannerQr = useCallback(() => {
    router.push('/(tabs)');
  }, [router]);

  const handleOpenImportByCode = useCallback(() => {
    setImportByCodeOpen(true);
  }, []);

  const handleOpenBackupTools = useCallback(() => {
    setBackupDialogOpen(true);
  }, []);

  // Swipe from left edge to open Google Keep-style sidebar drawer
  const leftEdgeSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX(20)
        .failOffsetY([-20, 20])
        .onEnd((event) => {
          if (event.translationX > 48 || event.velocityX > 400) {
            void Haptics.selectionAsync();
            setDrawerOpen(true);
          }
        }),
    []
  );

  const showFab = navView !== 'trash' && navView !== 'archive' && navView !== 'invites';

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className="relative flex-1">
        <NotesHeader
          eyebrow={headerMeta.eyebrow}
          title={headerMeta.title}
          pendingInvitesCount={pendingInvitesCount}
          layout={preferences.layout}
          sortBy={preferences.sortBy}
          canSyncCloud={canSyncCloud}
          isOnline={isOnline}
          isSyncing={isSyncing}
          pendingOpsCount={pendingOpsCount}
          onOpenDrawer={() => setDrawerOpen(true)}
          onManualSync={handleManualSync}
          onToggleLayout={() =>
            setLayout(preferences.layout === 'grid' ? 'list' : 'grid')
          }
          onSelectSort={setSortBy}
        />

        <NotesFilterBar
          navView={navView}
          searchQuery={searchQuery}
          quickLabelId={quickLabelId}
          labels={labels}
          hasSharedNotes={hasSharedNotes}
          trashedCount={trashedCount}
          canSyncCloud={canSyncCloud}
          pendingInvitesCount={pendingInvitesCount}
          onChangeSearch={setSearchQuery}
          onSelectQuickLabel={setQuickLabelId}
          onOpenAuthPrompt={() => openAuthPrompt('sync & share your lists across devices')}
          onOpenPendingInvites={() => setNavView('invites')}
          onEmptyTrash={handleEmptyTrash}
        />

        {navView === 'invites' ? (
          <PendingInvitesView
            invites={pendingInvites}
            canSyncCloud={canSyncCloud}
            isRefreshing={isSyncing}
            onRefresh={() => void refreshPendingInvites()}
            onRespond={async (noteId, accept) => {
              await respondToPendingInvite(noteId, accept);
              showToast(accept ? 'Joined shared list' : 'Invite declined', {
                tone: accept ? 'success' : 'default',
              });
            }}
            onOpenImportByCode={handleOpenImportByCode}
            onOpenScannerQr={handleOpenScannerQr}
            onOpenAuthPrompt={() => openAuthPrompt('accept live collaboration invites')}
          />
        ) : (
          <NotesMasonryList
            notes={filteredAndSortedNotes}
            labels={labels}
            layout={preferences.layout}
            navView={navView}
            searchQuery={searchQuery}
            canSyncCloud={canSyncCloud}
            isSyncing={isSyncing}
            selectedNoteId={actionSheetNoteId}
            onRefresh={handleManualSync}
            onOpenNote={handleOpenNote}
            onLongPressNote={handleLongPressNote}
            onReorderNotes={handleReorderNotes}
            onTogglePin={handleTogglePinWithUndo}
            onToggleCheckItem={toggleChecklistItemById}
            onRequestDeleteOrLeave={handleRequestDeleteOrLeave}
            onRestoreNote={handleRestoreNoteWithUndo}
          />
        )}

        {/* Thin Left-Edge Swipe Handle to Open Sidebar Drawer */}
        <GestureDetector gesture={leftEdgeSwipeGesture}>
          <View
            pointerEvents="box-only"
            className="absolute bottom-0 left-0 top-16 w-4"
          />
        </GestureDetector>

        <NotesFab visible={showFab} onCreateNote={handleCreateNote} />

        <NotesSidebarDrawer
          open={drawerOpen}
          navView={navView}
          notes={notes}
          labels={labels}
          pendingInvitesCount={pendingInvitesCount}
          canSyncCloud={canSyncCloud}
          isOnline={isOnline}
          isSyncing={isSyncing}
          pendingOpsCount={pendingOpsCount}
          lastSyncedAt={lastSyncedAt}
          onClose={() => setDrawerOpen(false)}
          onSelectView={(nextView) => {
            setNavView(nextView);
            setQuickLabelId('all');
          }}
          onOpenLabelManager={(focusCreate) => {
            setFocusCreateLabel(Boolean(focusCreate));
            setLabelManagerOpen(true);
          }}
          onOpenImportByCode={handleOpenImportByCode}
          onOpenScannerQr={handleOpenScannerQr}
          onOpenBackupTools={handleOpenBackupTools}
          onManualSync={handleManualSync}
        />

        <NoteActionsSheet
          note={actionSheetNote}
          labels={labels}
          canSyncCloud={canSyncCloud}
          onClose={() => setActionSheetNoteId(null)}
          onSelectColor={setNoteColor}
          onToggleLabel={toggleNoteLabel}
          onOpenLabelManager={(focusCreate) => {
            setFocusCreateLabel(Boolean(focusCreate));
            setLabelManagerOpen(true);
          }}
          onTogglePin={handleTogglePinWithUndo}
          onOpenCollaborators={handleOpenCollaborators}
          onOpenShareCopy={handleOpenShareCopy}
          onToggleArchive={handleToggleArchiveWithUndo}
          onRestore={handleRestoreNoteWithUndo}
          onRequestDeleteOrLeave={handleRequestDeleteOrLeave}
        />

        <NoteEditorDialog
          note={editingNote}
          visible={isTabFocused}
          isNewNote={isEditingNewNote}
          canSyncCloud={canSyncCloud}
          presenceBarSlot={
            editingNote ? (
              <NotePresenceBar
                note={editingNote}
                onPress={() => handleOpenCollaborators(editingNote)}
              />
            ) : null
          }
          onClose={handleCloseEditor}
          onCloseToAllNotes={handleCloseEditorToAll}
          onNavigateToTab={handleNavigateToTab}
          onOpenCollaborators={handleOpenCollaborators}
          onOpenShareCopy={handleOpenShareCopy}
          onRequestDeleteOrLeave={handleRequestDeleteOrLeave}
          onOpenLabelManager={() => {
            setFocusCreateLabel(false);
            setLabelManagerOpen(true);
          }}
          onNotify={showToast}
        />

        <CollaboratorsDialog
          note={collaboratorsNote}
          open={Boolean(collaboratorsNote)}
          onClose={() => setCollaboratorsNoteId(null)}
          onLeftNote={(leftId) => {
            if (editingNoteId === leftId) {
              setEditingNoteId(null);
              setIsEditingNewNote(false);
            }
            showToast('Left shared note', { tone: 'destructive' });
          }}
        />

        <ShareNoteDialog
          note={shareNote}
          open={Boolean(shareNote)}
          onClose={() => setShareNoteId(null)}
        />

        <ImportByCodeDialog
          open={importByCodeOpen}
          onClose={() => setImportByCodeOpen(false)}
          onResolved={(parsed) => setPendingCodeLink(parsed)}
        />

        <SharedNoteImportDialog
          token={pendingCodeLink?.kind === 'share' ? pendingCodeLink.token : null}
          sourceLabel="Link / Code"
          onClose={() => setPendingCodeLink(null)}
          onImported={(imported) => {
            setPendingCodeLink(null);
            setNavView('all');
            setQuickLabelId('all');
            setIsEditingNewNote(false);
            setEditingNoteId(imported.id);
            showToast('Imported list copy', { tone: 'success' });
          }}
        />

        <CollabInviteJoinDialog
          token={pendingCodeLink?.kind === 'collab' ? pendingCodeLink.token : null}
          sourceLabel="Link / Code"
          onClose={() => setPendingCodeLink(null)}
          onJoined={(joinedNoteId) => {
            setPendingCodeLink(null);
            setNavView('shared');
            setQuickLabelId('all');
            setIsEditingNewNote(false);
            setEditingNoteId(joinedNoteId);
            showToast('Joined live collaboration', { tone: 'success' });
          }}
        />

        <BackupImportExportDialog
          open={backupDialogOpen}
          onClose={() => setBackupDialogOpen(false)}
        />

        <LabelManagerDialog
          open={labelManagerOpen}
          autoFocusCreate={focusCreateLabel}
          onClose={() => setLabelManagerOpen(false)}
          onLabelDeleted={(deletedId) => {
            if (navView === `label:${deletedId}`) setNavView('all');
            if (quickLabelId === deletedId) setQuickLabelId('all');
          }}
          onNotify={showToast}
        />

        <NotesToast toast={isTabFocused ? toast : null} onDismiss={dismissToast} />
      </View>
    </SafeAreaView>
  );
}

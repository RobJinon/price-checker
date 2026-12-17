import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackupImportExportDialog } from '@/components/notes/backup-import-export-dialog';
import { CollabInviteJoinDialog } from '@/components/notes/collab-invite-join-dialog';
import { CollaboratorsDialog } from '@/components/notes/collaborators-dialog';
import { ImportByCodeDialog } from '@/components/notes/import-by-code-dialog';
import { LabelManagerDialog } from '@/components/notes/label-manager-dialog';
import { NoteEditorDialog } from '@/components/notes/note-editor-dialog';
import { NotePresenceBar } from '@/components/notes/note-presence-bar';
import { NotesFab } from '@/components/notes/notes-fab';
import { NotesFilterBar } from '@/components/notes/notes-filter-bar';
import { NotesHeader } from '@/components/notes/notes-header';
import { NotesMasonryList } from '@/components/notes/notes-masonry-list';
import { NotesSidebarDrawer } from '@/components/notes/notes-sidebar-drawer';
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
    setLayout,
    setSortBy,
    createNote,
    toggleNotePin,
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

  const [navView, setNavView] = useState<NotesNavView>('all');
  const [quickLabelId, setQuickLabelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [labelManagerOpen, setLabelManagerOpen] = useState(false);
  const [focusCreateLabel, setFocusCreateLabel] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [isEditingNewNote, setIsEditingNewNote] = useState(false);
  const [collaboratorsNoteId, setCollaboratorsNoteId] = useState<string | null>(null);
  const [shareNoteId, setShareNoteId] = useState<string | null>(null);
  const [importByCodeOpen, setImportByCodeOpen] = useState(false);
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [pendingCodeLink, setPendingCodeLink] = useState<ParsedNotesLink>(null);

  const editingNote = useMemo(
    () => (editingNoteId ? notes.find((n) => n.id === editingNoteId) ?? null : null),
    [editingNoteId, notes]
  );

  const collaboratorsNote = useMemo(
    () => (collaboratorsNoteId ? notes.find((n) => n.id === collaboratorsNoteId) ?? null : null),
    [collaboratorsNoteId, notes]
  );

  const shareNote = useMemo(
    () => (shareNoteId ? notes.find((n) => n.id === shareNoteId) ?? null : null),
    [shareNoteId, notes]
  );

  // Deep-link handling from push notifications (/(tabs)/notes?view=invites)
  useEffect(() => {
    if (params.view === 'invites') {
      setNavView('invites');
      setQuickLabelId('all');
      void refreshPendingInvites();
    } else if (params.view === 'shared') {
      setNavView('shared');
      setQuickLabelId('all');
    }
    if (typeof params.noteId === 'string' && params.noteId.trim()) {
      setEditingNoteId(params.noteId.trim());
    }
  }, [params.view, params.noteId, refreshPendingInvites]);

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
    void syncNow();
  }, [canSyncCloud, openAuthPrompt, syncNow]);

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
          },
        });
        return;
      }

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
        },
      });
    },
    [deleteNoteForever, editingNoteId, leaveSharedNote, moveNoteToTrash, showAlert, showConfirm]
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
      },
    });
  }, [emptyTrash, showConfirm, trashedCount]);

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
            onRespond={respondToPendingInvite}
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
            onRefresh={handleManualSync}
            onOpenNote={handleOpenNote}
            onTogglePin={(note) => toggleNotePin(note.id)}
            onToggleCheckItem={toggleChecklistItemById}
            onRequestDeleteOrLeave={handleRequestDeleteOrLeave}
            onRestoreNote={(note) => {
              restoreNoteFromTrash(note.id);
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            }}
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

        <NoteEditorDialog
          note={editingNote}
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
          onOpenCollaborators={handleOpenCollaborators}
          onOpenShareCopy={handleOpenShareCopy}
          onRequestDeleteOrLeave={handleRequestDeleteOrLeave}
          onOpenLabelManager={() => {
            setFocusCreateLabel(false);
            setLabelManagerOpen(true);
          }}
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
        />
      </View>
    </SafeAreaView>
  );
}

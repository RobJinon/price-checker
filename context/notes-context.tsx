import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { normalizeNoteColorId } from '@/constants/note-colors';
import { useAuth } from '@/context/auth-context';
import { useNotifications } from '@/context/notifications-context';
import {
  ChecklistItem,
  CollabInvitePreview,
  CollaboratorPermission,
  NoteCollaborator,
  NoteColorId,
  NoteItem,
  NoteLabel,
  NoteLayoutMode,
  NoteMode,
  NotePresencePeer,
  NoteSortOption,
  NotesBackupLabel,
  NotesBackupNote,
  NotesLocalSnapshot,
  NotesPreferences,
  PendingNoteInvite,
  RichTextBlock,
  SharedNotePreview,
  SharedNoteSnapshot,
} from '@/data/notes-types';
import { SyncUserIdentity, useNotesSync } from '@/hooks/use-notes-sync';
import {
  canEditNote,
  computeNotePlainText,
  computeReorderedNoteSortOrders,
  createEmptyRichTextDoc,
  generateUuid,
  normalizeChecklistItems,
  normalizeRichTextBlocks,
  plainTextToRichTextBlocks,
  purgeExpiredLocalTrash,
  toggleChecklistItem,
} from '@/lib/notes-helpers';
import {
  asyncStorageNotesAdapter,
  createEmptyNotesSnapshot,
  DEFAULT_NOTES_PREFERENCES,
  enqueueOutboxOperation,
  GUEST_NOTES_SCOPE,
  mergeGuestSnapshotIntoUser,
  recordDeletionTombstone,
  resolveNotesScopeKey,
} from '@/services/notes-local-storage';
import { supabase } from '@/utils/supabase';

export type CreateNoteOptions = {
  title?: string;
  textDoc?: RichTextBlock[];
  checklist?: ChecklistItem[];
  color?: NoteColorId;
  labelIds?: string[];
  isPinned?: boolean;
};

export type UpdateNoteContentPatch = {
  title?: string;
  mode?: NoteMode;
  textDoc?: RichTextBlock[];
  checklist?: ChecklistItem[];
  color?: NoteColorId;
};

type NotesContextValue = {
  notes: NoteItem[];
  labels: NoteLabel[];
  pendingInvites: PendingNoteInvite[];
  pendingInvitesCount: number;
  preferences: NotesPreferences;
  isHydrated: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  canSyncCloud: boolean;
  pendingOpsCount: number;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  activeOpenNoteId: string | null;
  resetToAllRequestId: number;

  // Preferences & Active Tab Navigation Coordination
  setLayout: (layout: NoteLayoutMode) => void;
  setSortBy: (sortBy: NoteSortOption) => void;
  setActiveOpenNoteId: (noteId: string | null) => void;
  requestResetToAll: () => void;

  // Note CRUD (0ms local save + outbox queue)
  createNote: (mode: NoteMode, options?: CreateNoteOptions) => NoteItem;
  updateNoteContent: (noteId: string, patch: UpdateNoteContentPatch) => void;
  toggleNotePin: (noteId: string) => void;
  toggleNoteArchive: (noteId: string) => void;
  moveNoteToTrash: (noteId: string) => void;
  restoreNoteFromTrash: (noteId: string) => void;
  deleteNoteForever: (noteId: string) => void;
  emptyTrash: () => void;
  toggleNoteLabel: (noteId: string, labelId: string) => void;
  setNoteColor: (noteId: string, color: NoteColorId) => void;
  reorderNotes: (orderedVisibleIds: string[]) => { switchedToDefaultSort: boolean };
  toggleChecklistItemById: (noteId: string, itemId: string) => void;

  // Labels CRUD
  createLabel: (name: string) => NoteLabel | null;
  renameLabel: (labelId: string, nextName: string) => boolean;
  deleteLabel: (labelId: string) => void;

  // Sync
  syncNow: () => Promise<boolean>;
  refreshPendingInvites: () => Promise<void>;
  setDragSyncPaused: (paused: boolean) => void;
  setEditingSyncPaused: (paused: boolean) => void;

  // Live Collaboration (Approved Accounts Only)
  inviteCollaboratorByEmail: (
    noteId: string,
    email: string,
    permission: CollaboratorPermission
  ) => Promise<NoteCollaborator>;
  updateCollaboratorPermission: (
    noteId: string,
    targetUserId: string,
    permission: CollaboratorPermission
  ) => Promise<void>;
  removeCollaborator: (noteId: string, targetUserId: string) => Promise<void>;
  leaveSharedNote: (noteId: string) => Promise<void>;
  respondToPendingInvite: (noteId: string, accept: boolean) => Promise<void>;
  createCollabInviteLink: (
    noteId: string,
    permission: CollaboratorPermission,
    expiresInHours?: number
  ) => Promise<{ token: string; permission: CollaboratorPermission; expiresAt: string | null }>;
  previewCollabInvite: (token: string) => Promise<CollabInvitePreview>;
  acceptCollabInvite: (token: string) => Promise<{ noteId: string; permission: string; status: string }>;

  // Share Copy (Approved Cloud Links) & Offline Portable Backup Import
  createShareLink: (
    noteId: string,
    expiresInDays?: number
  ) => Promise<{ token: string; expiresAt: string | null }>;
  previewSharedNote: (token: string) => Promise<SharedNotePreview>;
  importSharedNoteSnapshot: (snapshot: SharedNoteSnapshot, titleSuffix?: string) => NoteItem;
  importBackupData: (backup: {
    labels: NotesBackupLabel[];
    notes: NotesBackupNote[];
  }) => { importedNotes: number; importedLabels: number };

  // Realtime Presence
  subscribeToNotePresence: (
    noteId: string,
    onPeersChange: (peers: NotePresencePeer[]) => void
  ) => () => void;
};

const NotesContext = createContext<NotesContextValue | null>(null);

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const {
    user,
    isAuthenticated,
    isApproved,
    isBanned,
    isLoading: isAuthLoading,
    registerBeforeSignOut,
  } = useAuth();
  const { lastNoteInviteEventAt } = useNotifications();

  const [snapshot, setSnapshot] = useState<NotesLocalSnapshot>(createEmptyNotesSnapshot);
  const [preferences, setPreferences] = useState<NotesPreferences>(DEFAULT_NOTES_PREFERENCES);
  const [pendingInvites, setPendingInvites] = useState<PendingNoteInvite[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [outboxRevision, setOutboxRevision] = useState(0);
  const [isDragSyncPaused, setIsDragSyncPaused] = useState(false);
  const [isEditingSyncPaused, setIsEditingSyncPaused] = useState(false);
  const [activeOpenNoteId, setActiveOpenNoteId] = useState<string | null>(null);
  const [resetToAllRequestId, setResetToAllRequestId] = useState(0);

  const requestResetToAll = useCallback(() => {
    setResetToAllRequestId((prev) => prev + 1);
  }, []);

  // Automatically clear activeOpenNoteId if the referenced note is deleted, left, or on account switch
  useEffect(() => {
    if (!activeOpenNoteId) return;
    const exists = snapshot.notes.some((n) => n.id === activeOpenNoteId);
    if (!exists) {
      setActiveOpenNoteId(null);
    }
  }, [activeOpenNoteId, snapshot.notes]);

  const snapshotRef = useRef<NotesLocalSnapshot>(snapshot);
  const scopeKey = resolveNotesScopeKey(user?.id);
  const scopeKeyRef = useRef<string>(scopeKey);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    scopeKeyRef.current = scopeKey;
  }, [scopeKey]);

  const canSyncCloud = isAuthenticated && isApproved && !isBanned && Boolean(user?.id);

  const userIdentity = useMemo<SyncUserIdentity | null>(() => {
    if (!user?.id) return null;
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const fullName =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      user.email?.split('@')[0] ||
      'You';
    const avatarUrl =
      (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
      (typeof meta.picture === 'string' && meta.picture.trim()) ||
      null;
    return {
      id: user.id,
      email: (user.email ?? '').trim().toLowerCase(),
      displayName: fullName,
      avatarUrl,
    };
  }, [user]);

  const commitSnapshot = useCallback(
    (updater: (prev: NotesLocalSnapshot) => NotesLocalSnapshot) => {
      const prev = snapshotRef.current;
      const next = updater(prev);
      snapshotRef.current = next;
      setSnapshot(next);
      if (next.outbox !== prev.outbox && next.outbox.length > 0) {
        setOutboxRevision((rev) => rev + 1);
      }
      const targetScope = scopeKeyRef.current;
      void asyncStorageNotesAdapter.saveScope(targetScope, next);
      return next;
    },
    []
  );

  const applySyncedSnapshot = useCallback(async (next: NotesLocalSnapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
    await asyncStorageNotesAdapter.saveScope(scopeKeyRef.current, next);
  }, []);

  const getSnapshot = useCallback(() => snapshotRef.current, []);

  // Load persisted view/sort preferences once
  useEffect(() => {
    let mounted = true;
    void asyncStorageNotesAdapter.loadPreferences().then((loaded) => {
      if (mounted) setPreferences(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Hydrate account-scoped local storage, purge expired local trash, and auto-adopt guest notes on approved login
  useEffect(() => {
    if (isAuthLoading) return;
    let cancelled = false;
    setIsHydrated(false);

    void (async () => {
      const activeScope = resolveNotesScopeKey(user?.id);
      let loaded = await asyncStorageNotesAdapter.loadScope(activeScope);

      // Client-side 30-day Trash expiration cleanup
      const { remaining, purgedIds } = purgeExpiredLocalTrash(loaded.notes);
      if (purgedIds.length > 0) {
        let nextOutbox = loaded.outbox;
        let nextTombstones = loaded.tombstones;
        const nowIso = new Date().toISOString();
        for (const id of purgedIds) {
          nextTombstones = recordDeletionTombstone(nextTombstones, 'note', id);
          if (user?.id) {
            nextOutbox = enqueueOutboxOperation(nextOutbox, {
              kind: 'delete_note',
              noteId: id,
              queuedAt: nowIso,
            });
          }
        }
        loaded = {
          ...loaded,
          notes: remaining,
          outbox: nextOutbox,
          tombstones: nextTombstones,
        };
        await asyncStorageNotesAdapter.saveScope(activeScope, loaded);
      }

      // Adopt offline guest notes/labels automatically when signing in with an approved account
      if (userIdentity && canSyncCloud && activeScope !== GUEST_NOTES_SCOPE) {
        const guestSnapshot = await asyncStorageNotesAdapter.loadScope(GUEST_NOTES_SCOPE);
        if (guestSnapshot.notes.length > 0 || guestSnapshot.labels.length > 0) {
          const { merged } = mergeGuestSnapshotIntoUser(guestSnapshot, loaded, userIdentity);
          loaded = merged;
          await asyncStorageNotesAdapter.saveScope(activeScope, loaded);
          await asyncStorageNotesAdapter.clearScope(GUEST_NOTES_SCOPE);
        }
      }

      if (!cancelled) {
        snapshotRef.current = loaded;
        setSnapshot(loaded);
        if (!canSyncCloud) {
          setPendingInvites([]);
        }
        setIsHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, user?.id, canSyncCloud, userIdentity]);

  const {
    isOnline,
    isSyncing,
    lastSyncError,
    syncNow,
    refreshPendingInvites,
    subscribeToNotePresence,
  } = useNotesSync({
    user: userIdentity,
    canSyncCloud,
    isHydrated,
    outboxCount: snapshot.outbox.length,
    outboxRevision,
    isSyncPaused: isDragSyncPaused || isEditingSyncPaused,
    lastNoteInviteEventAt,
    getSnapshot,
    applySyncedSnapshot,
    setPendingInvites,
    registerBeforeSignOut,
  });

  // Preferences
  const setLayout = useCallback((layout: NoteLayoutMode) => {
    setPreferences((prev) => {
      const next = { ...prev, layout };
      void asyncStorageNotesAdapter.savePreferences(next);
      return next;
    });
  }, []);

  const setSortBy = useCallback((sortBy: NoteSortOption) => {
    setPreferences((prev) => {
      const next = { ...prev, sortBy };
      void asyncStorageNotesAdapter.savePreferences(next);
      return next;
    });
  }, []);

  // ============================================================================
  // Note CRUD (Instant 0ms local persistence + outbox queue)
  // ============================================================================

  const createNote = useCallback(
    (mode: NoteMode, options?: CreateNoteOptions): NoteItem => {
      const nowIso = new Date().toISOString();
      const textDoc = options?.textDoc ?? createEmptyRichTextDoc();
      const checklist =
        options?.checklist ??
        (mode === 'checklist'
          ? [{ id: generateUuid(), text: '', checked: false, indent: 0, updatedAt: nowIso }]
          : []);
      const plainText = computeNotePlainText(mode, textDoc, checklist);
      const existingNotes = snapshotRef.current.notes;
      const minSortOrder = existingNotes.reduce((min, n) => Math.min(min, n.sortOrder), 0);
      const nextSortOrder = existingNotes.length > 0 ? minSortOrder - 1 : 0;

      const newNote: NoteItem = {
        id: generateUuid(),
        ownerId: userIdentity?.id ?? null,
        ownerName: userIdentity?.displayName ?? 'You',
        ownerEmail: userIdentity?.email ?? '',
        ownerAvatarUrl: userIdentity?.avatarUrl ?? null,
        myRole: 'owner',
        title: options?.title ?? '',
        mode,
        textDoc,
        plainText,
        checklist,
        color: options?.color ?? 'default',
        isPinned: Boolean(options?.isPinned),
        status: 'active',
        trashedAt: null,
        labelIds: options?.labelIds ?? [],
        sortOrder: nextSortOrder,
        collaborators: [],
        version: 1,
        updatedBy: userIdentity?.id ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      commitSnapshot((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
        outbox: userIdentity
          ? enqueueOutboxOperation(prev.outbox, {
              kind: 'upsert_note',
              noteId: newNote.id,
              queuedAt: nowIso,
            })
          : prev.outbox,
      }));

      return newNote;
    },
    [commitSnapshot, userIdentity]
  );

  const updateNoteContent = useCallback(
    (noteId: string, patch: UpdateNoteContentPatch) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || !canEditNote(target)) return prev;

        const nextMode = patch.mode ?? target.mode;
        const nextTextDoc = patch.textDoc ?? target.textDoc;
        const nextChecklist = patch.checklist ?? target.checklist;
        const nextPlainText = computeNotePlainText(nextMode, nextTextDoc, nextChecklist);

        const updated: NoteItem = {
          ...target,
          title: patch.title !== undefined ? patch.title : target.title,
          mode: nextMode,
          textDoc: nextTextDoc,
          checklist: nextChecklist,
          plainText: nextPlainText,
          color: patch.color ?? target.color,
          version: target.version + 1,
          updatedBy: userIdentity?.id ?? target.updatedBy,
          updatedAt: nowIso,
        };

        return {
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, {
                kind: 'upsert_note',
                noteId,
                queuedAt: nowIso,
              })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const reorderNotes = useCallback(
    (orderedVisibleIds: string[]): { switchedToDefaultSort: boolean } => {
      const currentSort = preferences.sortBy;
      const switchedToDefaultSort = currentSort !== 'default';
      const nowIso = new Date().toISOString();

      commitSnapshot((prev) => {
        const updates = computeReorderedNoteSortOrders(
          prev.notes,
          orderedVisibleIds,
          currentSort
        );
        if (updates.size === 0) return prev;

        let nextOutbox = prev.outbox;
        const nextNotes = prev.notes.map((note) => {
          const nextOrder = updates.get(note.id);
          if (nextOrder === undefined) return note;
          if (userIdentity) {
            const opKind = note.myRole === 'owner' ? 'upsert_note' : 'update_collab_prefs';
            nextOutbox = enqueueOutboxOperation(nextOutbox, {
              kind: opKind,
              noteId: note.id,
              queuedAt: nowIso,
            });
          }
          return {
            ...note,
            sortOrder: nextOrder,
          };
        });

        return {
          ...prev,
          notes: nextNotes,
          outbox: nextOutbox,
        };
      });

      if (switchedToDefaultSort) {
        setSortBy('default');
      }

      return { switchedToDefaultSort };
    },
    [commitSnapshot, preferences.sortBy, setSortBy, userIdentity]
  );

  const toggleNotePin = useCallback(
    (noteId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || target.status === 'trashed') return prev;

        const nextPinned = !target.isPinned;
        const nextStatus = nextPinned && target.status === 'archived' ? 'active' : target.status;

        const updated: NoteItem = {
          ...target,
          isPinned: nextPinned,
          status: nextStatus,
          updatedAt: target.myRole === 'owner' ? nowIso : target.updatedAt,
        };

        const opKind = target.myRole === 'owner' ? 'upsert_note' : 'update_collab_prefs';

        return {
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, { kind: opKind, noteId, queuedAt: nowIso })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const toggleNoteArchive = useCallback(
    (noteId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || target.status === 'trashed') return prev;

        const nextStatus = target.status === 'archived' ? 'active' : 'archived';
        const updated: NoteItem = {
          ...target,
          status: nextStatus,
          isPinned: nextStatus === 'archived' ? false : target.isPinned,
          updatedAt: target.myRole === 'owner' ? nowIso : target.updatedAt,
        };

        const opKind = target.myRole === 'owner' ? 'upsert_note' : 'update_collab_prefs';

        return {
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, { kind: opKind, noteId, queuedAt: nowIso })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const moveNoteToTrash = useCallback(
    (noteId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || target.myRole !== 'owner') return prev;

        const updated: NoteItem = {
          ...target,
          status: 'trashed',
          isPinned: false,
          trashedAt: nowIso,
          updatedAt: nowIso,
        };

        return {
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, {
                kind: 'upsert_note',
                noteId,
                queuedAt: nowIso,
              })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const restoreNoteFromTrash = useCallback(
    (noteId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || target.myRole !== 'owner' || target.status !== 'trashed') return prev;

        const updated: NoteItem = {
          ...target,
          status: 'active',
          trashedAt: null,
          updatedAt: nowIso,
        };

        return {
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, {
                kind: 'upsert_note',
                noteId,
                queuedAt: nowIso,
              })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const deleteNoteForever = useCallback(
    (noteId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || target.myRole !== 'owner') return prev;

        return {
          ...prev,
          notes: prev.notes.filter((n) => n.id !== noteId),
          tombstones: recordDeletionTombstone(prev.tombstones, 'note', noteId),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, {
                kind: 'delete_note',
                noteId,
                queuedAt: nowIso,
              })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const emptyTrash = useCallback(() => {
    const nowIso = new Date().toISOString();
    commitSnapshot((prev) => {
      const trashedOwned = prev.notes.filter(
        (n) => n.myRole === 'owner' && n.status === 'trashed'
      );
      if (trashedOwned.length === 0) return prev;

      const trashedIds = new Set(trashedOwned.map((n) => n.id));
      let nextOutbox = prev.outbox;
      let nextTombstones = prev.tombstones;

      for (const note of trashedOwned) {
        nextTombstones = recordDeletionTombstone(nextTombstones, 'note', note.id);
        if (userIdentity) {
          nextOutbox = enqueueOutboxOperation(nextOutbox, {
            kind: 'delete_note',
            noteId: note.id,
            queuedAt: nowIso,
          });
        }
      }

      return {
        ...prev,
        notes: prev.notes.filter((n) => !trashedIds.has(n.id)),
        outbox: nextOutbox,
        tombstones: nextTombstones,
      };
    });
  }, [commitSnapshot, userIdentity]);

  const toggleNoteLabel = useCallback(
    (noteId: string, labelId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target) return prev;

        const hasLabel = target.labelIds.includes(labelId);
        const nextLabelIds = hasLabel
          ? target.labelIds.filter((id) => id !== labelId)
          : [...target.labelIds, labelId];

        const updated: NoteItem = {
          ...target,
          labelIds: nextLabelIds,
          updatedAt: target.myRole === 'owner' ? nowIso : target.updatedAt,
        };

        const opKind = target.myRole === 'owner' ? 'upsert_note' : 'update_collab_prefs';

        return {
          ...prev,
          notes: prev.notes.map((n) => (n.id === noteId ? updated : n)),
          outbox: userIdentity
            ? enqueueOutboxOperation(prev.outbox, { kind: opKind, noteId, queuedAt: nowIso })
            : prev.outbox,
        };
      });
    },
    [commitSnapshot, userIdentity]
  );

  const setNoteColor = useCallback(
    (noteId: string, color: NoteColorId) => {
      updateNoteContent(noteId, { color });
    },
    [updateNoteContent]
  );

  const toggleChecklistItemById = useCallback(
    (noteId: string, itemId: string) => {
      const target = snapshotRef.current.notes.find((n) => n.id === noteId);
      if (!target || !canEditNote(target) || target.mode !== 'checklist') return;
      const nextChecklist = toggleChecklistItem(target.checklist, itemId);
      updateNoteContent(noteId, { checklist: nextChecklist });
    },
    [updateNoteContent]
  );

  // ============================================================================
  // Labels CRUD
  // ============================================================================

  const createLabel = useCallback(
    (rawName: string): NoteLabel | null => {
      const name = rawName.trim().slice(0, 60);
      if (!name) return null;

      const existing = snapshotRef.current.labels.find(
        (l) => l.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) return existing;

      const nowIso = new Date().toISOString();
      const newLabel: NoteLabel = {
        id: generateUuid(),
        userId: userIdentity?.id ?? null,
        name,
        sortOrder: snapshotRef.current.labels.length,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      commitSnapshot((prev) => ({
        ...prev,
        labels: [...prev.labels, newLabel],
        outbox: userIdentity
          ? enqueueOutboxOperation(prev.outbox, {
              kind: 'upsert_label',
              labelId: newLabel.id,
              queuedAt: nowIso,
            })
          : prev.outbox,
      }));

      return newLabel;
    },
    [commitSnapshot, userIdentity]
  );

  const renameLabel = useCallback(
    (labelId: string, rawNextName: string): boolean => {
      const nextName = rawNextName.trim().slice(0, 60);
      if (!nextName) return false;

      const duplicate = snapshotRef.current.labels.some(
        (l) => l.id !== labelId && l.name.trim().toLowerCase() === nextName.toLowerCase()
      );
      if (duplicate) return false;

      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => ({
        ...prev,
        labels: prev.labels.map((l) =>
          l.id === labelId ? { ...l, name: nextName, updatedAt: nowIso } : l
        ),
        outbox: userIdentity
          ? enqueueOutboxOperation(prev.outbox, {
              kind: 'upsert_label',
              labelId,
              queuedAt: nowIso,
            })
          : prev.outbox,
      }));

      return true;
    },
    [commitSnapshot, userIdentity]
  );

  const deleteLabel = useCallback(
    (labelId: string) => {
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => ({
        ...prev,
        labels: prev.labels.filter((l) => l.id !== labelId),
        notes: prev.notes.map((note) =>
          note.labelIds.includes(labelId)
            ? { ...note, labelIds: note.labelIds.filter((id) => id !== labelId) }
            : note
        ),
        tombstones: recordDeletionTombstone(prev.tombstones, 'label', labelId),
        outbox: userIdentity
          ? enqueueOutboxOperation(prev.outbox, {
              kind: 'delete_label',
              labelId,
              queuedAt: nowIso,
            })
          : prev.outbox,
      }));
    },
    [commitSnapshot, userIdentity]
  );

  // ============================================================================
  // Cloud Collaboration & Sharing RPC Helpers (Approved Accounts Only)
  // ============================================================================

  const ensureNoteSyncedForCloudAction = useCallback(
    async (noteId: string) => {
      if (!canSyncCloud || !userIdentity) {
        throw new Error('An approved account is required for cloud sharing and collaboration.');
      }
      if (!isOnline) {
        throw new Error('You appear to be offline. Connect to the internet and try again.');
      }
      const hasPending = snapshotRef.current.outbox.some(
        (op) => 'noteId' in op && op.noteId === noteId
      );
      if (hasPending) {
        const ok = await syncNow();
        if (!ok) {
          throw new Error('Could not sync this note to the cloud yet. Please try again.');
        }
      }
    },
    [canSyncCloud, userIdentity, isOnline, syncNow]
  );

  const inviteCollaboratorByEmail = useCallback(
    async (
      noteId: string,
      email: string,
      permission: CollaboratorPermission
    ): Promise<NoteCollaborator> => {
      await ensureNoteSyncedForCloudAction(noteId);

      const { data, error } = await supabase.rpc('invite_note_collaborator_by_email', {
        p_note_id: noteId,
        p_email: email.trim().toLowerCase(),
        p_permission: permission,
      });

      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) {
        throw new Error('Could not send invitation. Please try again.');
      }

      const invited: NoteCollaborator = {
        userId: row.user_id,
        email: row.email,
        displayName: row.display_name || row.email,
        avatarUrl: row.avatar_url ?? null,
        permission: row.permission === 'viewer' ? 'viewer' : 'editor',
        inviteStatus: 'pending',
        invitedAt: row.invited_at ?? new Date().toISOString(),
        acceptedAt: null,
      };

      commitSnapshot((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                collaborators: [
                  ...n.collaborators.filter((c) => c.userId !== invited.userId),
                  invited,
                ],
              }
            : n
        ),
      }));

      return invited;
    },
    [ensureNoteSyncedForCloudAction, commitSnapshot]
  );

  const updateCollaboratorPermission = useCallback(
    async (noteId: string, targetUserId: string, permission: CollaboratorPermission) => {
      if (!canSyncCloud) {
        throw new Error('Approved account required.');
      }

      const { error } = await supabase
        .from('note_collaborators')
        .update({ permission })
        .eq('note_id', noteId)
        .eq('user_id', targetUserId);

      if (error) throw new Error(error.message);

      commitSnapshot((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                collaborators: n.collaborators.map((c) =>
                  c.userId === targetUserId ? { ...c, permission } : c
                ),
              }
            : n
        ),
      }));
    },
    [canSyncCloud, commitSnapshot]
  );

  const removeCollaborator = useCallback(
    async (noteId: string, targetUserId: string) => {
      if (!canSyncCloud) {
        throw new Error('Approved account required.');
      }

      const { error } = await supabase
        .from('note_collaborators')
        .delete()
        .eq('note_id', noteId)
        .eq('user_id', targetUserId);

      if (error) throw new Error(error.message);

      commitSnapshot((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                collaborators: n.collaborators.filter((c) => c.userId !== targetUserId),
              }
            : n
        ),
      }));
    },
    [canSyncCloud, commitSnapshot]
  );

  const leaveSharedNote = useCallback(
    async (noteId: string) => {
      if (!canSyncCloud || !userIdentity) {
        throw new Error('Approved account required.');
      }

      const { error } = await supabase
        .from('note_collaborators')
        .delete()
        .eq('note_id', noteId)
        .eq('user_id', userIdentity.id);

      if (error) throw new Error(error.message);

      commitSnapshot((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n.id !== noteId),
        outbox: prev.outbox.filter((op) => !('noteId' in op && op.noteId === noteId)),
      }));
    },
    [canSyncCloud, userIdentity, commitSnapshot]
  );

  const respondToPendingInvite = useCallback(
    async (noteId: string, accept: boolean) => {
      if (!canSyncCloud) {
        throw new Error('Approved account required.');
      }

      const { error } = await supabase.rpc('respond_to_note_invite', {
        p_note_id: noteId,
        p_accept: accept,
      });

      if (error) throw new Error(error.message);

      setPendingInvites((prev) => prev.filter((inv) => inv.noteId !== noteId));
      if (accept) {
        await syncNow();
      }
    },
    [canSyncCloud, syncNow]
  );

  const createCollabInviteLink = useCallback(
    async (
      noteId: string,
      permission: CollaboratorPermission,
      expiresInHours = 168
    ): Promise<{ token: string; permission: CollaboratorPermission; expiresAt: string | null }> => {
      await ensureNoteSyncedForCloudAction(noteId);

      const { data, error } = await supabase.rpc('create_note_collab_invite', {
        p_note_id: noteId,
        p_permission: permission,
        p_expires_in_hours: expiresInHours,
      });

      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.token) {
        throw new Error('Could not generate collaboration invite code.');
      }

      return {
        token: row.token,
        permission: row.permission === 'viewer' ? 'viewer' : 'editor',
        expiresAt: row.expires_at ?? null,
      };
    },
    [ensureNoteSyncedForCloudAction]
  );

  const previewCollabInvite = useCallback(
    async (token: string): Promise<CollabInvitePreview> => {
      if (!canSyncCloud) {
        throw new Error('An approved account is required to join live collaboration.');
      }

      const { data, error } = await supabase.rpc('get_note_collab_invite_preview', {
        p_token: token.trim().toUpperCase(),
      });

      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) {
        throw new Error('This collaboration invite link or code is invalid, expired, or revoked.');
      }

      return {
        token: row.token,
        noteId: row.note_id,
        ownerId: row.owner_id,
        ownerName: row.owner_name || 'Owner',
        ownerAvatarUrl: row.owner_avatar_url ?? null,
        permission: row.permission === 'viewer' ? 'viewer' : 'editor',
        title: row.title || '',
        mode: row.mode === 'checklist' ? 'checklist' : 'text',
        color: normalizeNoteColorId(row.color),
        previewText: row.preview_text || '',
        itemCount: typeof row.item_count === 'number' ? row.item_count : 0,
        alreadyMember: Boolean(row.already_member),
        isOwner: Boolean(row.is_owner),
        expiresAt: row.expires_at ?? null,
      };
    },
    [canSyncCloud]
  );

  const acceptCollabInvite = useCallback(
    async (token: string): Promise<{ noteId: string; permission: string; status: string }> => {
      if (!canSyncCloud) {
        throw new Error('An approved account is required to join live collaboration.');
      }

      const { data, error } = await supabase.rpc('accept_note_collab_invite', {
        p_token: token.trim().toUpperCase(),
      });

      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.note_id) {
        throw new Error('Could not join this collaboration.');
      }

      await syncNow();
      return {
        noteId: row.note_id,
        permission: row.permission || 'editor',
        status: row.status || 'accepted',
      };
    },
    [canSyncCloud, syncNow]
  );

  const createShareLink = useCallback(
    async (
      noteId: string,
      expiresInDays = 30
    ): Promise<{ token: string; expiresAt: string | null }> => {
      await ensureNoteSyncedForCloudAction(noteId);

      const { data, error } = await supabase.rpc('create_note_share', {
        p_note_id: noteId,
        p_expires_in_days: expiresInDays,
      });

      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.token) {
        throw new Error('Could not generate share link.');
      }

      return {
        token: row.token,
        expiresAt: row.expires_at ?? null,
      };
    },
    [ensureNoteSyncedForCloudAction]
  );

  const previewSharedNote = useCallback(
    async (token: string): Promise<SharedNotePreview> => {
      if (!canSyncCloud) {
        throw new Error('An approved account is required to import cloud share links.');
      }

      const { data, error } = await supabase.rpc('get_shared_note', {
        p_token: token.trim().toUpperCase(),
      });

      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || !row.snapshot) {
        throw new Error('This share link or code is invalid, expired, or revoked.');
      }

      const raw = row.snapshot as Record<string, unknown>;
      const mode: NoteMode = raw.mode === 'checklist' ? 'checklist' : 'text';
      const textDoc = normalizeRichTextBlocks(raw.text_doc);
      const checklist = normalizeChecklistItems(raw.checklist);
      const plainText =
        typeof raw.plain_text === 'string' && raw.plain_text
          ? raw.plain_text
          : computeNotePlainText(mode, textDoc, checklist);

      return {
        token: row.token,
        ownerDisplayName: row.owner_display_name || 'Price Checker User',
        snapshot: {
          title: typeof raw.title === 'string' ? raw.title : '',
          mode,
          textDoc: textDoc.length > 0 ? textDoc : plainTextToRichTextBlocks(plainText),
          plainText,
          checklist,
          color: normalizeNoteColorId(raw.color),
        },
        createdAt: row.created_at,
        expiresAt: row.expires_at ?? null,
      };
    },
    [canSyncCloud]
  );

  const importSharedNoteSnapshot = useCallback(
    (shared: SharedNoteSnapshot, titleSuffix = ' (Copy)'): NoteItem => {
      const nowIso = new Date().toISOString();
      const baseTitle = shared.title.trim() || 'Shared List';
      const checklist = shared.checklist.map((item) => ({
        ...item,
        id: generateUuid(),
        updatedAt: nowIso,
      }));
      const textDoc = shared.textDoc.map((block) => ({
        ...block,
        id: generateUuid(),
      }));

      return createNote(shared.mode, {
        title: `${baseTitle}${titleSuffix}`,
        textDoc: textDoc.length > 0 ? textDoc : createEmptyRichTextDoc(),
        checklist,
        color: shared.color,
      });
    },
    [createNote]
  );

  const importBackupData = useCallback(
    (backup: { labels: NotesBackupLabel[]; notes: NotesBackupNote[] }) => {
      const nowIso = new Date().toISOString();
      let importedLabels = 0;
      let importedNotes = 0;

      commitSnapshot((prev) => {
        const existingLabelByLowerName = new Map(
          prev.labels.map((l) => [l.name.trim().toLowerCase(), l])
        );
        const labelIdRemap = new Map<string, string>();
        const nextLabels = [...prev.labels];
        let nextOutbox = [...prev.outbox];

        for (const incomingLabel of backup.labels) {
          const key = incomingLabel.name.trim().toLowerCase();
          const match = existingLabelByLowerName.get(key);
          if (match) {
            labelIdRemap.set(incomingLabel.id, match.id);
          } else {
            const newId = generateUuid();
            labelIdRemap.set(incomingLabel.id, newId);
            const created: NoteLabel = {
              id: newId,
              userId: userIdentity?.id ?? null,
              name: incomingLabel.name.trim().slice(0, 60),
              sortOrder: nextLabels.length,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            nextLabels.push(created);
            existingLabelByLowerName.set(key, created);
            importedLabels += 1;
            if (userIdentity) {
              nextOutbox = enqueueOutboxOperation(nextOutbox, {
                kind: 'upsert_label',
                labelId: newId,
                queuedAt: nowIso,
              });
            }
          }
        }

        const nextNotes = [...prev.notes];
        for (const incomingNote of backup.notes) {
          const newId = generateUuid();
          const remappedLabels = Array.from(
            new Set(
              incomingNote.labelIds
                .map((lid) => labelIdRemap.get(lid))
                .filter((lid): lid is string => Boolean(lid))
            )
          );
          const imported: NoteItem = {
            id: newId,
            ownerId: userIdentity?.id ?? null,
            ownerName: userIdentity?.displayName ?? 'You',
            ownerEmail: userIdentity?.email ?? '',
            ownerAvatarUrl: userIdentity?.avatarUrl ?? null,
            myRole: 'owner',
            title: incomingNote.title,
            mode: incomingNote.mode,
            textDoc: incomingNote.textDoc.map((b) => ({ ...b, id: generateUuid() })),
            plainText: incomingNote.plainText,
            checklist: incomingNote.checklist.map((c) => ({ ...c, id: generateUuid() })),
            color: incomingNote.color,
            isPinned: incomingNote.isPinned && incomingNote.status === 'active',
            status: incomingNote.status,
            trashedAt: incomingNote.status === 'trashed' ? incomingNote.trashedAt ?? nowIso : null,
            labelIds: remappedLabels,
            sortOrder: incomingNote.sortOrder,
            collaborators: [],
            version: 1,
            updatedBy: userIdentity?.id ?? null,
            createdAt: incomingNote.createdAt || nowIso,
            updatedAt: nowIso,
          };
          nextNotes.unshift(imported);
          importedNotes += 1;
          if (userIdentity) {
            nextOutbox = enqueueOutboxOperation(nextOutbox, {
              kind: 'upsert_note',
              noteId: newId,
              queuedAt: nowIso,
            });
          }
        }

        return {
          ...prev,
          labels: nextLabels,
          notes: nextNotes,
          outbox: nextOutbox,
        };
      });

      return { importedNotes, importedLabels };
    },
    [commitSnapshot, userIdentity]
  );

  const value = useMemo<NotesContextValue>(
    () => ({
      notes: snapshot.notes,
      labels: snapshot.labels,
      pendingInvites,
      pendingInvitesCount: pendingInvites.length,
      preferences,
      isHydrated,
      isOnline,
      isSyncing,
      canSyncCloud,
      pendingOpsCount: snapshot.outbox.length,
      lastSyncedAt: snapshot.lastSyncedAt,
      lastSyncError,
      activeOpenNoteId,
      resetToAllRequestId,
      setLayout,
      setSortBy,
      setActiveOpenNoteId,
      requestResetToAll,
      createNote,
      updateNoteContent,
      toggleNotePin,
      toggleNoteArchive,
      moveNoteToTrash,
      restoreNoteFromTrash,
      deleteNoteForever,
      emptyTrash,
      toggleNoteLabel,
      setNoteColor,
      reorderNotes,
      toggleChecklistItemById,
      createLabel,
      renameLabel,
      deleteLabel,
      syncNow,
      refreshPendingInvites,
      setDragSyncPaused: setIsDragSyncPaused,
      setEditingSyncPaused: setIsEditingSyncPaused,
      inviteCollaboratorByEmail,
      updateCollaboratorPermission,
      removeCollaborator,
      leaveSharedNote,
      respondToPendingInvite,
      createCollabInviteLink,
      previewCollabInvite,
      acceptCollabInvite,
      createShareLink,
      previewSharedNote,
      importSharedNoteSnapshot,
      importBackupData,
      subscribeToNotePresence,
    }),
    [
      snapshot,
      pendingInvites,
      preferences,
      isHydrated,
      isOnline,
      isSyncing,
      canSyncCloud,
      lastSyncError,
      activeOpenNoteId,
      resetToAllRequestId,
      setLayout,
      setSortBy,
      requestResetToAll,
      createNote,
      updateNoteContent,
      toggleNotePin,
      toggleNoteArchive,
      moveNoteToTrash,
      restoreNoteFromTrash,
      deleteNoteForever,
      emptyTrash,
      toggleNoteLabel,
      setNoteColor,
      reorderNotes,
      toggleChecklistItemById,
      createLabel,
      renameLabel,
      deleteLabel,
      syncNow,
      refreshPendingInvites,
      inviteCollaboratorByEmail,
      updateCollaboratorPermission,
      removeCollaborator,
      leaveSharedNote,
      respondToPendingInvite,
      createCollabInviteLink,
      previewCollabInvite,
      acceptCollabInvite,
      createShareLink,
      previewSharedNote,
      importSharedNoteSnapshot,
      importBackupData,
      subscribeToNotePresence,
    ]
  );

  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes() {
  const context = useContext(NotesContext);
  if (!context) {
    throw new Error('useNotes must be used within a NotesProvider');
  }
  return context;
}

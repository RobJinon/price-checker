import NetInfo from '@react-native-community/netinfo';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { normalizeNoteColorId } from '@/constants/note-colors';
import {
  CollaboratorInviteStatus,
  CollaboratorPermission,
  NoteCollaborator,
  NoteItem,
  NoteLabel,
  NoteMode,
  NoteOutboxOperation,
  NotePresencePeer,
  NotesLocalSnapshot,
  NoteStatus,
  PendingNoteInvite,
} from '@/data/notes-types';
import {
  computeNotePlainText,
  mergeChecklistItems,
  normalizeChecklistItems,
  normalizeRichTextBlocks,
  plainTextToRichTextBlocks,
} from '@/lib/notes-helpers';
import { supabase } from '@/utils/supabase';

type DbNoteLabelRow = {
  id: string;
  user_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type DbNoteRow = {
  id: string;
  user_id: string;
  title: string;
  mode: string;
  text_doc: unknown;
  plain_text: string;
  checklist: unknown;
  color: string;
  is_pinned: boolean;
  status: string;
  trashed_at: string | null;
  label_ids: string[] | null;
  sort_order: number;
  version: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

type DbMyCollabRow = {
  note_id: string;
  user_id: string;
  permission: string;
  status: string;
  is_pinned: boolean;
  is_archived: boolean;
  label_ids: string[] | null;
  sort_order: number;
};

type DbNoteMemberRpcRow = {
  note_id: string;
  user_id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  permission: string;
  status: string;
  is_owner: boolean;
  invited_at: string | null;
  accepted_at: string | null;
};

type DbPendingInviteRpcRow = {
  note_id: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  owner_avatar_url: string | null;
  permission: string;
  title: string;
  mode: string;
  color: string;
  preview_text: string;
  item_count: number;
  invited_at: string;
};

export type SyncUserIdentity = {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
};

type UseNotesSyncOptions = {
  user: SyncUserIdentity | null;
  canSyncCloud: boolean;
  isHydrated: boolean;
  outboxCount: number;
  outboxRevision: number;
  isSyncPaused: boolean;
  lastNoteInviteEventAt: string | null;
  getSnapshot: () => NotesLocalSnapshot;
  applySyncedSnapshot: (next: NotesLocalSnapshot) => Promise<void>;
  setPendingInvites: (invites: PendingNoteInvite[]) => void;
  registerBeforeSignOut: (handler: () => Promise<void>) => () => void;
};

export function useNotesSync({
  user,
  canSyncCloud,
  isHydrated,
  outboxCount,
  outboxRevision,
  isSyncPaused,
  lastNoteInviteEventAt,
  getSnapshot,
  applySyncedSnapshot,
  setPendingInvites,
  registerBeforeSignOut,
}: UseNotesSyncOptions) {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const isOnlineRef = useRef(true);
  const isSyncPausedRef = useRef(isSyncPaused);
  isSyncPausedRef.current = isSyncPaused;
  const syncInFlightRef = useRef(false);
  const pendingResyncRef = useRef(false);
  const hasPurgedServerTrashRef = useRef(false);
  const syncChannelRef = useRef<RealtimeChannel | null>(null);
  const presenceChannelsRef = useRef<Set<RealtimeChannel>>(new Set());
  const realtimeDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentLocalNotePushesRef = useRef<Map<string, number>>(new Map());
  const recentLocalLabelPushesRef = useRef<Map<string, number>>(new Map());

  // Monitor network connectivity via NetInfo
  useEffect(() => {
    let mounted = true;

    void NetInfo.fetch()
      .then((state) => {
        if (!mounted) return;
        const online = state.isConnected !== false && state.isInternetReachable !== false;
        isOnlineRef.current = online;
        setIsOnline(online);
      })
      .catch(() => {});

    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected !== false && state.isInternetReachable !== false;
      const wasOffline = !isOnlineRef.current;
      isOnlineRef.current = online;
      setIsOnline(online);
      if (wasOffline && online) {
        pendingResyncRef.current = true;
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const refreshPendingInvites = useCallback(async () => {
    if (!canSyncCloud || !user?.id || !isOnlineRef.current) {
      if (!canSyncCloud) setPendingInvites([]);
      return;
    }

    try {
      const { data, error } = await supabase.rpc('list_my_pending_note_invites');
      if (error) throw error;

      const rows = (Array.isArray(data) ? data : []) as DbPendingInviteRpcRow[];
      const mapped: PendingNoteInvite[] = rows.map((row) => ({
        noteId: row.note_id,
        ownerId: row.owner_id,
        ownerName: row.owner_name || 'Owner',
        ownerEmail: row.owner_email || '',
        ownerAvatarUrl: row.owner_avatar_url ?? null,
        permission: row.permission === 'viewer' ? 'viewer' : 'editor',
        title: row.title || '',
        mode: row.mode === 'checklist' ? 'checklist' : 'text',
        color: normalizeNoteColorId(row.color),
        previewText: row.preview_text || '',
        itemCount: typeof row.item_count === 'number' ? row.item_count : 0,
        invitedAt: row.invited_at,
      }));
      setPendingInvites(mapped);
    } catch (error) {
      console.warn('[NotesSync] Failed to refresh pending invites:', error);
    }
  }, [canSyncCloud, user?.id, setPendingInvites]);

  const pushSingleOutboxOp = useCallback(
    async (op: NoteOutboxOperation, snapshot: NotesLocalSnapshot, userId: string): Promise<boolean> => {
      if (op.kind === 'upsert_label') {
        const label = snapshot.labels.find((l) => l.id === op.labelId);
        if (!label) return true;
        const { error } = await supabase.from('user_note_labels').upsert(
          {
            id: label.id,
            user_id: userId,
            name: label.name.trim(),
            sort_order: label.sortOrder,
            created_at: label.createdAt,
            updated_at: label.updatedAt,
          },
          { onConflict: 'id' }
        );
        if (error) throw error;
        return true;
      }

      if (op.kind === 'delete_label') {
        const { error } = await supabase
          .from('user_note_labels')
          .delete()
          .eq('id', op.labelId)
          .eq('user_id', userId);
        if (error) throw error;
        return true;
      }

      if (op.kind === 'delete_note') {
        const { error } = await supabase
          .from('user_notes')
          .delete()
          .eq('id', op.noteId)
          .eq('user_id', userId);
        if (error) throw error;
        return true;
      }

      if (op.kind === 'update_collab_prefs') {
        const note = snapshot.notes.find((n) => n.id === op.noteId);
        if (!note || note.myRole === 'owner') return true;
        const { error } = await supabase
          .from('note_collaborators')
          .update({
            is_pinned: note.isPinned,
            is_archived: note.status === 'archived',
            label_ids: note.labelIds,
            sort_order: note.sortOrder,
          })
          .eq('note_id', note.id)
          .eq('user_id', userId);
        if (error) throw error;
        return true;
      }

      if (op.kind === 'upsert_note') {
        const note = snapshot.notes.find((n) => n.id === op.noteId);
        if (!note) return true;

        if (note.myRole === 'owner') {
          const { error } = await supabase.from('user_notes').upsert(
            {
              id: note.id,
              user_id: userId,
              title: note.title,
              mode: note.mode,
              text_doc: note.textDoc,
              plain_text: note.plainText,
              checklist: note.checklist,
              color: note.color,
              is_pinned: note.isPinned,
              status: note.status,
              trashed_at: note.trashedAt,
              label_ids: note.labelIds,
              sort_order: note.sortOrder,
              updated_by: userId,
              created_at: note.createdAt,
              updated_at: note.updatedAt,
            },
            { onConflict: 'id' }
          );
          if (error) throw error;
          return true;
        }

        if (note.myRole === 'editor') {
          // Collaborators only patch shared content fields (trigger guards owner fields)
          const { error } = await supabase
            .from('user_notes')
            .update({
              title: note.title,
              mode: note.mode,
              text_doc: note.textDoc,
              plain_text: note.plainText,
              checklist: note.checklist,
              color: note.color,
              updated_by: userId,
            })
            .eq('id', note.id);
          if (error) throw error;
          return true;
        }

        return true;
      }

      return true;
    },
    []
  );

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (!canSyncCloud || !user?.id || !isHydrated) {
      return false;
    }

    if (!isOnlineRef.current) {
      setLastSyncError('Offline — changes queued locally');
      return false;
    }

    if (syncInFlightRef.current) {
      pendingResyncRef.current = true;
      return false;
    }

    syncInFlightRef.current = true;
    setIsSyncing(true);
    setLastSyncError(null);

    try {
      // 1. Push queued outbox operations (labels first so label_ids references exist)
      const currentSnapshot = getSnapshot();
      const orderedOutbox = [...currentSnapshot.outbox].sort((a, b) => {
        const rank = (op: NoteOutboxOperation) =>
          op.kind === 'upsert_label' ? 0 : op.kind === 'delete_label' ? 1 : 2;
        return rank(a) - rank(b);
      });

      const failedOps: NoteOutboxOperation[] = [];
      const justPushedNoteIds = new Set<string>();
      let firstPushError: string | null = null;

      for (const op of orderedOutbox) {
        try {
          if (op.kind === 'upsert_note' || op.kind === 'update_collab_prefs') {
            recentLocalNotePushesRef.current.set(op.noteId, Date.now());
          } else if (op.kind === 'upsert_label') {
            recentLocalLabelPushesRef.current.set(op.labelId, Date.now());
          }
          await pushSingleOutboxOp(op, currentSnapshot, user.id);
          if (op.kind === 'upsert_note') {
            justPushedNoteIds.add(op.noteId);
            recentLocalNotePushesRef.current.set(op.noteId, Date.now());
          } else if (op.kind === 'update_collab_prefs') {
            recentLocalNotePushesRef.current.set(op.noteId, Date.now());
          } else if (op.kind === 'upsert_label') {
            recentLocalLabelPushesRef.current.set(op.labelId, Date.now());
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.warn('[NotesSync] Outbox op failed:', op.kind, message);
          if (!firstPushError) firstPushError = message;
          failedOps.push(op);
        }
      }

      // 2. Best-effort 30-day server trash purge once per session
      if (!hasPurgedServerTrashRef.current) {
        hasPurgedServerTrashRef.current = true;
        void supabase.rpc('purge_my_expired_trashed_notes');
      }

      // 3. Pull authoritative cloud state in parallel
      const [labelsRes, notesRes, myCollabRes, membersRes, invitesRes] = await Promise.all([
        supabase
          .from('user_note_labels')
          .select('*')
          .eq('user_id', user.id)
          .order('sort_order', { ascending: true }),
        supabase.from('user_notes').select('*').order('updated_at', { ascending: false }),
        supabase
          .from('note_collaborators')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'accepted'),
        supabase.rpc('list_my_note_members'),
        supabase.rpc('list_my_pending_note_invites'),
      ]);

      if (labelsRes.error) throw labelsRes.error;
      if (notesRes.error) throw notesRes.error;
      if (myCollabRes.error) throw myCollabRes.error;

      // Re-read latest snapshot in case user typed while network calls were in flight
      const latestLocal = getSnapshot();
      const processedSet = new Set(
        orderedOutbox
          .filter((op) => !failedOps.includes(op))
          .map((op) => `${op.kind}:${'noteId' in op ? op.noteId : op.labelId}:${op.queuedAt}`)
      );

      const remainingOutbox = latestLocal.outbox.filter((op) => {
        const key = `${op.kind}:${'noteId' in op ? op.noteId : op.labelId}:${op.queuedAt}`;
        return !processedSet.has(key);
      });

      const pendingNoteUpsertIds = new Set(
        remainingOutbox.filter((op) => op.kind === 'upsert_note').map((op) => op.noteId)
      );
      const pendingCollabPrefIds = new Set(
        remainingOutbox.filter((op) => op.kind === 'update_collab_prefs').map((op) => op.noteId)
      );
      const pendingNoteDeleteIds = new Set(
        remainingOutbox.filter((op) => op.kind === 'delete_note').map((op) => op.noteId)
      );
      const pendingLabelUpsertIds = new Set(
        remainingOutbox.filter((op) => op.kind === 'upsert_label').map((op) => op.labelId)
      );
      const pendingLabelDeleteIds = new Set(
        remainingOutbox.filter((op) => op.kind === 'delete_label').map((op) => op.labelId)
      );

      // Build labels
      const remoteLabels: NoteLabel[] = ((labelsRes.data ?? []) as DbNoteLabelRow[])
        .filter((row) => !pendingLabelDeleteIds.has(row.id))
        .map((row) => ({
          id: row.id,
          userId: row.user_id,
          name: row.name,
          sortOrder: row.sort_order ?? 0,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        }));

      const mergedLabelsById = new Map<string, NoteLabel>();
      for (const rl of remoteLabels) {
        mergedLabelsById.set(rl.id, rl);
      }
      for (const ll of latestLocal.labels) {
        if (pendingLabelUpsertIds.has(ll.id)) {
          mergedLabelsById.set(ll.id, ll);
        }
      }
      const mergedLabels = Array.from(mergedLabelsById.values()).sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
      );

      // Build collaborator personal state map & members lookup
      const myCollabByNoteId = new Map<string, DbMyCollabRow>();
      for (const row of (myCollabRes.data ?? []) as DbMyCollabRow[]) {
        myCollabByNoteId.set(row.note_id, row);
      }

      const ownerByNoteId = new Map<string, DbNoteMemberRpcRow>();
      const collaboratorsByNoteId = new Map<string, NoteCollaborator[]>();
      if (!membersRes.error && Array.isArray(membersRes.data)) {
        for (const m of membersRes.data as DbNoteMemberRpcRow[]) {
          if (m.is_owner) {
            ownerByNoteId.set(m.note_id, m);
          } else {
            const list = collaboratorsByNoteId.get(m.note_id) ?? [];
            list.push({
              userId: m.user_id,
              email: m.email || '',
              displayName: m.display_name || m.email || 'Collaborator',
              avatarUrl: m.avatar_url ?? null,
              permission: (m.permission === 'viewer' ? 'viewer' : 'editor') as CollaboratorPermission,
              inviteStatus: (m.status === 'pending' ? 'pending' : 'accepted') as CollaboratorInviteStatus,
              invitedAt: m.invited_at,
              acceptedAt: m.accepted_at,
            });
            collaboratorsByNoteId.set(m.note_id, list);
          }
        }
      }

      const localNotesById = new Map(latestLocal.notes.map((n) => [n.id, n]));
      const mergedNotesById = new Map<string, NoteItem>();

      for (const row of (notesRes.data ?? []) as DbNoteRow[]) {
        if (pendingNoteDeleteIds.has(row.id)) continue;

        const isOwner = row.user_id === user.id;
        const myCollab = myCollabByNoteId.get(row.id);
        const ownerMember = ownerByNoteId.get(row.id);
        const mode: NoteMode = row.mode === 'checklist' ? 'checklist' : 'text';
        const rawTextDoc = normalizeRichTextBlocks(row.text_doc);
        const textDoc =
          rawTextDoc.length > 0
            ? rawTextDoc
            : row.plain_text
              ? plainTextToRichTextBlocks(row.plain_text)
              : [];
        const checklist = normalizeChecklistItems(row.checklist, row.updated_at);
        const plainText = row.plain_text || computeNotePlainText(mode, textDoc, checklist);

        const effectiveStatus: NoteStatus = isOwner
          ? row.status === 'archived' || row.status === 'trashed'
            ? row.status
            : 'active'
          : myCollab?.is_archived
            ? 'archived'
            : 'active';

        const remoteNote: NoteItem = {
          id: row.id,
          ownerId: row.user_id,
          ownerName: isOwner
            ? user.displayName
            : ownerMember?.display_name || ownerMember?.email || 'Owner',
          ownerEmail: isOwner ? user.email : ownerMember?.email || '',
          ownerAvatarUrl: isOwner ? user.avatarUrl : (ownerMember?.avatar_url ?? null),
          myRole: isOwner
            ? 'owner'
            : myCollab?.permission === 'viewer'
              ? 'viewer'
              : 'editor',
          title: row.title ?? '',
          mode,
          textDoc,
          plainText,
          checklist,
          color: normalizeNoteColorId(row.color),
          isPinned: isOwner ? Boolean(row.is_pinned) : Boolean(myCollab?.is_pinned),
          status: effectiveStatus,
          trashedAt: isOwner && effectiveStatus === 'trashed' ? row.trashed_at : null,
          labelIds: isOwner
            ? Array.isArray(row.label_ids)
              ? row.label_ids
              : []
            : Array.isArray(myCollab?.label_ids)
              ? myCollab.label_ids
              : [],
          sortOrder: isOwner ? (row.sort_order ?? 0) : (myCollab?.sort_order ?? 0),
          collaborators: collaboratorsByNoteId.get(row.id) ?? [],
          version: row.version ?? 1,
          updatedBy: row.updated_by ?? null,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };

        const localNote = localNotesById.get(row.id);

        if (localNote && pendingNoteUpsertIds.has(row.id)) {
          // Only merge against remote when remote isn't merely our own push from this sync cycle.
          // Otherwise, newly deleted or reordered local items could be resurrected/reverted mid-flight.
          const isOwnJustPushedEcho =
            justPushedNoteIds.has(row.id) && remoteNote.updatedBy === user.id;
          const mergedChecklist =
            !isOwnJustPushedEcho &&
            localNote.mode === 'checklist' &&
            remoteNote.mode === 'checklist'
              ? mergeChecklistItems(localNote.checklist, remoteNote.checklist)
              : localNote.checklist;

          mergedNotesById.set(row.id, {
            ...localNote,
            ownerName: remoteNote.ownerName,
            ownerEmail: remoteNote.ownerEmail,
            ownerAvatarUrl: remoteNote.ownerAvatarUrl,
            myRole: remoteNote.myRole,
            collaborators: remoteNote.collaborators,
            checklist: mergedChecklist,
            plainText: computeNotePlainText(localNote.mode, localNote.textDoc, mergedChecklist),
            version: Math.max(localNote.version, remoteNote.version),
          });
        } else if (localNote && pendingCollabPrefIds.has(row.id)) {
          mergedNotesById.set(row.id, {
            ...remoteNote,
            isPinned: localNote.isPinned,
            status: localNote.status,
            labelIds: localNote.labelIds,
            sortOrder: localNote.sortOrder,
          });
        } else {
          mergedNotesById.set(row.id, remoteNote);
        }
      }

      // Keep brand-new local notes still waiting in the outbox
      for (const localNote of latestLocal.notes) {
        if (!mergedNotesById.has(localNote.id) && pendingNoteUpsertIds.has(localNote.id)) {
          mergedNotesById.set(localNote.id, localNote);
        }
      }

      const nextSnapshot: NotesLocalSnapshot = {
        schemaVersion: 1,
        notes: Array.from(mergedNotesById.values()),
        labels: mergedLabels,
        outbox: remainingOutbox,
        tombstones: latestLocal.tombstones,
        lastSyncedAt: firstPushError ? latestLocal.lastSyncedAt : new Date().toISOString(),
      };

      await applySyncedSnapshot(nextSnapshot);

      if (!invitesRes.error && Array.isArray(invitesRes.data)) {
        const mappedInvites: PendingNoteInvite[] = (
          invitesRes.data as DbPendingInviteRpcRow[]
        ).map((row) => ({
          noteId: row.note_id,
          ownerId: row.owner_id,
          ownerName: row.owner_name || 'Owner',
          ownerEmail: row.owner_email || '',
          ownerAvatarUrl: row.owner_avatar_url ?? null,
          permission: row.permission === 'viewer' ? 'viewer' : 'editor',
          title: row.title || '',
          mode: row.mode === 'checklist' ? 'checklist' : 'text',
          color: normalizeNoteColorId(row.color),
          previewText: row.preview_text || '',
          itemCount: typeof row.item_count === 'number' ? row.item_count : 0,
          invitedAt: row.invited_at,
        }));
        setPendingInvites(mappedInvites);
      }

      if (firstPushError) {
        setLastSyncError(firstPushError);
        return false;
      }

      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Sync failed. Your changes remain saved locally.';
      console.warn('[NotesSync] Cloud sync failed:', message);
      setLastSyncError(message);
      return false;
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);

      if (pendingResyncRef.current && !isSyncPausedRef.current) {
        pendingResyncRef.current = false;
        setTimeout(() => {
          if (!isSyncPausedRef.current) {
            void syncNow();
          } else {
            pendingResyncRef.current = true;
          }
        }, 250);
      }
    }
  }, [
    canSyncCloud,
    user,
    isHydrated,
    getSnapshot,
    pushSingleOutboxOp,
    applySyncedSnapshot,
    setPendingInvites,
  ]);

  // Initial sync on approved login / hydration + reconnect sync
  useEffect(() => {
    if (!canSyncCloud || !user?.id || !isHydrated || !isOnline) return;
    void syncNow();
  }, [canSyncCloud, user?.id, isHydrated, isOnline, syncNow]);

  // True 3.5s inactivity debounce: resets on every local edit (outboxRevision) and pauses while dragging
  useEffect(() => {
    if (
      !canSyncCloud ||
      !user?.id ||
      !isHydrated ||
      !isOnline ||
      outboxCount === 0 ||
      isSyncPaused
    ) {
      return;
    }
    const timer = setTimeout(() => {
      if (!isSyncPausedRef.current) {
        void syncNow();
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, [
    canSyncCloud,
    user?.id,
    isHydrated,
    isOnline,
    outboxCount,
    outboxRevision,
    isSyncPaused,
    syncNow,
  ]);

  // Flush deferred Realtime resync once drag interaction finishes
  useEffect(() => {
    if (!isSyncPaused && pendingResyncRef.current && canSyncCloud && user?.id && isHydrated && isOnline) {
      pendingResyncRef.current = false;
      const timer = setTimeout(() => {
        if (!isSyncPausedRef.current) {
          void syncNow();
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [isSyncPaused, canSyncCloud, user?.id, isHydrated, isOnline, syncNow]);

  // Refresh pending invites when a note_collaborator_invited push/event fires
  useEffect(() => {
    if (!lastNoteInviteEventAt || !canSyncCloud) return;
    void refreshPendingInvites();
  }, [lastNoteInviteEventAt, canSyncCloud, refreshPendingInvites]);

  // Realtime subscriptions + AppState foreground sync
  useEffect(() => {
    if (!canSyncCloud || !user?.id) {
      if (syncChannelRef.current) {
        void supabase.removeChannel(syncChannelRef.current);
        syncChannelRef.current = null;
      }
      hasPurgedServerTrashRef.current = false;
      return;
    }

    const SELF_ECHO_WINDOW_MS = 5000;

    const scheduleRealtimePull = () => {
      if (isSyncPausedRef.current) {
        pendingResyncRef.current = true;
        return;
      }
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
      }
      realtimeDebounceTimerRef.current = setTimeout(() => {
        if (isSyncPausedRef.current) {
          pendingResyncRef.current = true;
          return;
        }
        void syncNow();
      }, 450);
    };

    const handleNoteRealtimeChange = (payload: {
      eventType?: string;
      new?: Record<string, unknown>;
    }) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        const rowId = typeof payload.new?.id === 'string' ? payload.new.id : null;
        const updatedBy =
          typeof payload.new?.updated_by === 'string' ? payload.new.updated_by : null;
        if (rowId && updatedBy === user.id) {
          const pushedAt = recentLocalNotePushesRef.current.get(rowId) ?? 0;
          if (Date.now() - pushedAt < SELF_ECHO_WINDOW_MS) {
            return;
          }
        }
      }
      scheduleRealtimePull();
    };

    const handleLabelRealtimeChange = (payload: {
      eventType?: string;
      new?: Record<string, unknown>;
    }) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        const labelId = typeof payload.new?.id === 'string' ? payload.new.id : null;
        const rowUserId = typeof payload.new?.user_id === 'string' ? payload.new.user_id : null;
        if (labelId && rowUserId === user.id) {
          const pushedAt = recentLocalLabelPushesRef.current.get(labelId) ?? 0;
          if (Date.now() - pushedAt < SELF_ECHO_WINDOW_MS) {
            return;
          }
        }
      }
      scheduleRealtimePull();
    };

    const channel = supabase
      .channel(`notes-sync-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_notes' },
        handleNoteRealtimeChange
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'note_collaborators' },
        scheduleRealtimePull
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_note_labels' },
        handleLabelRealtimeChange
      )
      .subscribe();

    syncChannelRef.current = channel;

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (!isOnlineRef.current) return;
      if (nextState === 'active' && !isSyncPausedRef.current) {
        void syncNow();
      } else if (
        (nextState === 'background' || nextState === 'inactive') &&
        getSnapshot().outbox.length > 0
      ) {
        // Flush pending local changes right before backgrounding so <3.5s edits aren't stranded
        void syncNow();
      }
    });

    return () => {
      appStateSub.remove();
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
        realtimeDebounceTimerRef.current = null;
      }
      if (syncChannelRef.current === channel) {
        syncChannelRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [canSyncCloud, user?.id, syncNow, getSnapshot]);

  // Tear down all Realtime & Presence channels cleanly BEFORE sign-out / account switch
  useEffect(() => {
    return registerBeforeSignOut(async () => {
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
        realtimeDebounceTimerRef.current = null;
      }
      if (syncChannelRef.current) {
        const ch = syncChannelRef.current;
        syncChannelRef.current = null;
        await supabase.removeChannel(ch);
      }
      const presenceChannels = Array.from(presenceChannelsRef.current);
      presenceChannelsRef.current.clear();
      await Promise.allSettled(presenceChannels.map((ch) => supabase.removeChannel(ch)));
      hasPurgedServerTrashRef.current = false;
    });
  }, [registerBeforeSignOut]);

  /**
   * Subscribes to live Realtime Presence for a specific collaborative note
   * (`note:<noteId>`) and reports other currently active editors/viewers.
   */
  const subscribeToNotePresence = useCallback(
    (noteId: string, onPeersChange: (peers: NotePresencePeer[]) => void): (() => void) => {
      if (!canSyncCloud || !user?.id || !noteId) {
        onPeersChange([]);
        return () => {};
      }

      const channel = supabase.channel(`note:${noteId}`, {
        config: {
          presence: { key: user.id },
        },
      });

      const emitPeers = () => {
        const presenceState = channel.presenceState<NotePresencePeer>();
        const peers: NotePresencePeer[] = [];
        for (const [key, entries] of Object.entries(presenceState)) {
          if (key === user.id || !Array.isArray(entries) || entries.length === 0) continue;
          const latest = entries[entries.length - 1];
          if (!latest) continue;
          peers.push({
            userId: latest.userId || key,
            displayName: latest.displayName || 'Collaborator',
            avatarUrl: latest.avatarUrl ?? null,
            activeAt: latest.activeAt || new Date().toISOString(),
          });
        }
        onPeersChange(peers);
      };

      channel
        .on('presence', { event: 'sync' }, emitPeers)
        .on('presence', { event: 'join' }, emitPeers)
        .on('presence', { event: 'leave' }, emitPeers)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            void channel.track({
              userId: user.id,
              displayName: user.displayName,
              avatarUrl: user.avatarUrl,
              activeAt: new Date().toISOString(),
            });
          }
        });

      presenceChannelsRef.current.add(channel);

      return () => {
        presenceChannelsRef.current.delete(channel);
        onPeersChange([]);
        void channel.untrack().finally(() => {
          void supabase.removeChannel(channel);
        });
      };
    },
    [canSyncCloud, user]
  );

  return {
    isOnline,
    isSyncing,
    lastSyncError,
    syncNow,
    refreshPendingInvites,
    subscribeToNotePresence,
  };
}

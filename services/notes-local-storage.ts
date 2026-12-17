import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  NoteOutboxOperation,
  NotesDeletionTombstone,
  NotesLocalSnapshot,
  NotesPreferences,
} from '@/data/notes-types';
import { generateUuid } from '@/lib/notes-helpers';

const SCOPE_KEY_PREFIX = '@price-checker/notes/v1/scope:';
const PREFS_STORAGE_KEY = '@price-checker/notes/v1/prefs';

export const GUEST_NOTES_SCOPE = 'guest';

export const DEFAULT_NOTES_PREFERENCES: NotesPreferences = {
  layout: 'grid',
  sortBy: 'default',
};

export function createEmptyNotesSnapshot(): NotesLocalSnapshot {
  return {
    schemaVersion: 1,
    notes: [],
    labels: [],
    outbox: [],
    tombstones: [],
    lastSyncedAt: null,
  };
}

export function resolveNotesScopeKey(userId?: string | null): string {
  return userId && userId.trim() ? userId.trim() : GUEST_NOTES_SCOPE;
}

/**
 * Swappable local persistence interface.
 * Currently backed by AsyncStorage; can later be replaced by an expo-sqlite
 * implementation without touching NotesProvider or any UI screens.
 */
export interface NotesLocalStorageAdapter {
  loadScope(scopeKey: string): Promise<NotesLocalSnapshot>;
  saveScope(scopeKey: string, snapshot: NotesLocalSnapshot): Promise<void>;
  clearScope(scopeKey: string): Promise<void>;
  loadPreferences(): Promise<NotesPreferences>;
  savePreferences(prefs: NotesPreferences): Promise<void>;
}

function normalizeSnapshot(raw: unknown): NotesLocalSnapshot {
  if (!raw || typeof raw !== 'object') {
    return createEmptyNotesSnapshot();
  }
  const obj = raw as Partial<NotesLocalSnapshot>;
  return {
    schemaVersion: 1,
    notes: Array.isArray(obj.notes) ? obj.notes : [],
    labels: Array.isArray(obj.labels) ? obj.labels : [],
    outbox: Array.isArray(obj.outbox) ? obj.outbox : [],
    tombstones: Array.isArray(obj.tombstones) ? obj.tombstones : [],
    lastSyncedAt: typeof obj.lastSyncedAt === 'string' ? obj.lastSyncedAt : null,
  };
}

export const asyncStorageNotesAdapter: NotesLocalStorageAdapter = {
  async loadScope(scopeKey: string): Promise<NotesLocalSnapshot> {
    try {
      const raw = await AsyncStorage.getItem(`${SCOPE_KEY_PREFIX}${scopeKey}`);
      if (!raw) return createEmptyNotesSnapshot();
      return normalizeSnapshot(JSON.parse(raw));
    } catch (error) {
      console.warn('[NotesStorage] Failed to load scope:', scopeKey, error);
      return createEmptyNotesSnapshot();
    }
  },

  async saveScope(scopeKey: string, snapshot: NotesLocalSnapshot): Promise<void> {
    try {
      await AsyncStorage.setItem(`${SCOPE_KEY_PREFIX}${scopeKey}`, JSON.stringify(snapshot));
    } catch (error) {
      console.warn('[NotesStorage] Failed to save scope:', scopeKey, error);
    }
  },

  async clearScope(scopeKey: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(`${SCOPE_KEY_PREFIX}${scopeKey}`);
    } catch (error) {
      console.warn('[NotesStorage] Failed to clear scope:', scopeKey, error);
    }
  },

  async loadPreferences(): Promise<NotesPreferences> {
    try {
      const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return DEFAULT_NOTES_PREFERENCES;
      const parsed = JSON.parse(raw) as Partial<NotesPreferences>;
      return {
        layout: parsed.layout === 'list' ? 'list' : 'grid',
        sortBy:
          parsed.sortBy === 'modified' || parsed.sortBy === 'created' ? parsed.sortBy : 'default',
      };
    } catch {
      return DEFAULT_NOTES_PREFERENCES;
    }
  },

  async savePreferences(prefs: NotesPreferences): Promise<void> {
    try {
      await AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch (error) {
      console.warn('[NotesStorage] Failed to save preferences:', error);
    }
  },
};

/**
 * Deduplicates outbox operations so rapid typing or repeated toggles never
 * pile up duplicate sync requests for the same note or label.
 */
export function enqueueOutboxOperation(
  outbox: NoteOutboxOperation[],
  nextOp: NoteOutboxOperation
): NoteOutboxOperation[] {
  const filtered = outbox.filter((existing) => {
    if (
      (nextOp.kind === 'upsert_note' ||
        nextOp.kind === 'delete_note' ||
        nextOp.kind === 'update_collab_prefs') &&
      (existing.kind === 'upsert_note' ||
        existing.kind === 'delete_note' ||
        existing.kind === 'update_collab_prefs')
    ) {
      if (existing.noteId !== nextOp.noteId) return true;
      // A delete supersedes any prior upsert/collab update for the same note
      if (nextOp.kind === 'delete_note') return false;
      return existing.kind !== nextOp.kind;
    }

    if (
      (nextOp.kind === 'upsert_label' || nextOp.kind === 'delete_label') &&
      (existing.kind === 'upsert_label' || existing.kind === 'delete_label')
    ) {
      if (existing.labelId !== nextOp.labelId) return true;
      if (nextOp.kind === 'delete_label') return false;
      return existing.kind !== nextOp.kind;
    }

    return true;
  });

  return [...filtered, nextOp];
}

export function recordDeletionTombstone(
  tombstones: NotesDeletionTombstone[],
  entity: 'note' | 'label',
  id: string
): NotesDeletionTombstone[] {
  const nowIso = new Date().toISOString();
  const next = tombstones.filter((t) => !(t.entity === entity && t.id === id));
  next.push({ entity, id, deletedAt: nowIso });
  // Cap tombstones to last 90 days to keep local storage compact
  const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
  return next.filter((t) => (Date.parse(t.deletedAt) || Date.now()) >= cutoffMs);
}

/**
 * Adopts guest/local-only notes and labels into a signed-in user's scope and
 * queues them in the sync outbox so nothing created offline before approval is lost.
 */
export function mergeGuestSnapshotIntoUser(
  guestSnapshot: NotesLocalSnapshot,
  userSnapshot: NotesLocalSnapshot,
  user: { id: string; email: string; displayName: string; avatarUrl: string | null }
): { merged: NotesLocalSnapshot; adoptedCount: number } {
  if (guestSnapshot.notes.length === 0 && guestSnapshot.labels.length === 0) {
    return { merged: userSnapshot, adoptedCount: 0 };
  }

  const nowIso = new Date().toISOString();
  const existingLabelByLowerName = new Map(
    userSnapshot.labels.map((l) => [l.name.trim().toLowerCase(), l])
  );
  const labelIdRemap = new Map<string, string>();
  const mergedLabels = [...userSnapshot.labels];
  let outbox = [...userSnapshot.outbox];

  for (const guestLabel of guestSnapshot.labels) {
    const key = guestLabel.name.trim().toLowerCase();
    const existing = existingLabelByLowerName.get(key);
    if (existing) {
      labelIdRemap.set(guestLabel.id, existing.id);
    } else {
      const nextId = mergedLabels.some((l) => l.id === guestLabel.id)
        ? generateUuid()
        : guestLabel.id;
      labelIdRemap.set(guestLabel.id, nextId);
      const adoptedLabel = {
        ...guestLabel,
        id: nextId,
        userId: user.id,
        updatedAt: nowIso,
      };
      mergedLabels.push(adoptedLabel);
      existingLabelByLowerName.set(key, adoptedLabel);
      outbox = enqueueOutboxOperation(outbox, {
        kind: 'upsert_label',
        labelId: nextId,
        queuedAt: nowIso,
      });
    }
  }

  const existingNoteIds = new Set(userSnapshot.notes.map((n) => n.id));
  const mergedNotes = [...userSnapshot.notes];
  let adoptedCount = 0;

  for (const guestNote of guestSnapshot.notes) {
    const nextNoteId = existingNoteIds.has(guestNote.id) ? generateUuid() : guestNote.id;
    existingNoteIds.add(nextNoteId);
    const remappedLabelIds = Array.from(
      new Set(guestNote.labelIds.map((lid) => labelIdRemap.get(lid) ?? lid))
    );
    mergedNotes.unshift({
      ...guestNote,
      id: nextNoteId,
      ownerId: user.id,
      ownerName: user.displayName,
      ownerEmail: user.email,
      ownerAvatarUrl: user.avatarUrl,
      myRole: 'owner',
      collaborators: [],
      labelIds: remappedLabelIds,
      updatedBy: user.id,
      updatedAt: guestNote.updatedAt || nowIso,
    });
    outbox = enqueueOutboxOperation(outbox, {
      kind: 'upsert_note',
      noteId: nextNoteId,
      queuedAt: nowIso,
    });
    adoptedCount += 1;
  }

  return {
    merged: {
      ...userSnapshot,
      notes: mergedNotes,
      labels: mergedLabels,
      outbox,
    },
    adoptedCount,
  };
}

export type NoteColorId =
  | 'default'
  | 'coral'
  | 'peach'
  | 'sand'
  | 'mint'
  | 'sage'
  | 'fog'
  | 'dusk'
  | 'blossom'
  | 'clay';

export type NoteMode = 'text' | 'checklist';
export type NoteStatus = 'active' | 'archived' | 'trashed';
export type NoteLayoutMode = 'grid' | 'list';
export type NoteSortOption = 'default' | 'modified' | 'created';
export type NotesNavView = 'all' | 'shared' | 'invites' | 'archive' | 'trash' | `label:${string}`;

export type CollaboratorPermission = 'editor' | 'viewer';
export type CollaboratorInviteStatus = 'pending' | 'accepted';
export type NoteAccessRole = 'owner' | CollaboratorPermission;

export type RichTextSize = 'sm' | 'md' | 'lg' | 'xl';

export type RichTextSpan = {
  text: string;
  bold?: boolean;
  italic?: boolean;
};

export type RichTextBlock = {
  id: string;
  size: RichTextSize;
  spans: RichTextSpan[];
};

export type ChecklistItem = {
  id: string;
  text: string;
  checked: boolean;
  indent?: 0 | 1;
  updatedAt: string;
};

export type NoteLabel = {
  id: string;
  userId: string | null;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type NoteCollaborator = {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  permission: CollaboratorPermission;
  inviteStatus: CollaboratorInviteStatus;
  invitedAt?: string | null;
  acceptedAt?: string | null;
};

export type NoteItem = {
  id: string;
  ownerId: string | null;
  ownerName: string;
  ownerEmail: string;
  ownerAvatarUrl: string | null;
  myRole: NoteAccessRole;
  title: string;
  mode: NoteMode;
  textDoc: RichTextBlock[];
  plainText: string;
  checklist: ChecklistItem[];
  color: NoteColorId;
  /** Current user's personal pin state (private per collaborator). */
  isPinned: boolean;
  /**
   * Effective status for the current user:
   * - Owner: mirrors user_notes.status ('active' | 'archived' | 'trashed')
   * - Collaborator: 'archived' when note_collaborators.is_archived is true, else 'active'
   */
  status: NoteStatus;
  trashedAt: string | null;
  /** Current user's personal label IDs (private per collaborator). */
  labelIds: string[];
  /** Current user's personal sort order. */
  sortOrder: number;
  collaborators: NoteCollaborator[];
  version: number;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PendingNoteInvite = {
  noteId: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerAvatarUrl: string | null;
  permission: CollaboratorPermission;
  title: string;
  mode: NoteMode;
  color: NoteColorId;
  previewText: string;
  itemCount: number;
  invitedAt: string;
};

export type SharedNoteSnapshot = {
  title: string;
  mode: NoteMode;
  textDoc: RichTextBlock[];
  plainText: string;
  checklist: ChecklistItem[];
  color: NoteColorId;
};

export type SharedNotePreview = {
  token: string;
  ownerDisplayName: string;
  snapshot: SharedNoteSnapshot;
  createdAt: string;
  expiresAt: string | null;
};

export type CollabInvitePreview = {
  token: string;
  noteId: string;
  ownerId: string;
  ownerName: string;
  ownerAvatarUrl: string | null;
  permission: CollaboratorPermission;
  title: string;
  mode: NoteMode;
  color: NoteColorId;
  previewText: string;
  itemCount: number;
  alreadyMember: boolean;
  isOwner: boolean;
  expiresAt: string | null;
};

export type NotePresencePeer = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  activeAt: string;
};

export type NoteOutboxOperation =
  | { kind: 'upsert_note'; noteId: string; queuedAt: string }
  | { kind: 'update_collab_prefs'; noteId: string; queuedAt: string }
  | { kind: 'delete_note'; noteId: string; queuedAt: string }
  | { kind: 'upsert_label'; labelId: string; queuedAt: string }
  | { kind: 'delete_label'; labelId: string; queuedAt: string };

export type NotesDeletionTombstone = {
  entity: 'note' | 'label';
  id: string;
  deletedAt: string;
};

export type NotesPreferences = {
  layout: NoteLayoutMode;
  sortBy: NoteSortOption;
};

export type NotesLocalSnapshot = {
  schemaVersion: 1;
  notes: NoteItem[];
  labels: NoteLabel[];
  outbox: NoteOutboxOperation[];
  tombstones: NotesDeletionTombstone[];
  lastSyncedAt: string | null;
};

export type NotesBackupLabel = {
  id: string;
  name: string;
  sortOrder: number;
};

export type NotesBackupNote = {
  id: string;
  title: string;
  mode: NoteMode;
  textDoc: RichTextBlock[];
  plainText: string;
  checklist: ChecklistItem[];
  color: NoteColorId;
  isPinned: boolean;
  status: NoteStatus;
  trashedAt: string | null;
  labelIds: string[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type NotesBackupFile = {
  schemaVersion: 1;
  app: 'price-checker';
  exportedAt: string;
  labels: NotesBackupLabel[];
  notes: NotesBackupNote[];
};

export type ParsedNotesLink =
  | { kind: 'share'; token: string }
  | { kind: 'collab'; token: string }
  | null;

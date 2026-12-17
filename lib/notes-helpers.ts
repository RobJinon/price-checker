import { normalizeNoteColorId } from '@/constants/note-colors';
import {
  ChecklistItem,
  NoteCollaborator,
  NoteItem,
  NoteLabel,
  NoteMode,
  NoteSortOption,
  NotesBackupFile,
  NotesBackupLabel,
  NotesBackupNote,
  NotesNavView,
  NoteStatus,
  ParsedNotesLink,
  RichTextBlock,
  RichTextSize,
  RichTextSpan,
} from '@/data/notes-types';

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const NOTE_APP_SCHEMES = [
  'price-checker',
  'price-checker-alpha',
  'price-checker-dev',
] as const;

const VALID_RICH_SIZES = new Set<RichTextSize>(['sm', 'md', 'lg', 'xl']);
const AVATAR_PALETTE = [
  '#0ea5e9',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#10b981',
  '#ef4444',
  '#14b8a6',
  '#6366f1',
];

/** RFC 4122 v4 UUID generator safe across Hermes, JSC, and Web. */
export function generateUuid(): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
  return (
    hex.slice(0, 4).join('') +
    '-' +
    hex.slice(4, 6).join('') +
    '-' +
    hex.slice(6, 8).join('') +
    '-' +
    hex.slice(8, 10).join('') +
    '-' +
    hex.slice(10, 16).join('')
  );
}

// ============================================================================
// Rich Text & Checklist Conversion Helpers
// ============================================================================

export function createEmptyRichTextDoc(): RichTextBlock[] {
  return [{ id: generateUuid(), size: 'md', spans: [{ text: '' }] }];
}

export function normalizeRichTextBlocks(raw: unknown): RichTextBlock[] {
  if (!Array.isArray(raw)) return [];
  const normalized: RichTextBlock[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const size: RichTextSize =
      typeof obj.size === 'string' && VALID_RICH_SIZES.has(obj.size as RichTextSize)
        ? (obj.size as RichTextSize)
        : 'md';
    const rawSpans = Array.isArray(obj.spans) ? obj.spans : [];
    const spans: RichTextSpan[] = [];

    for (const spanEntry of rawSpans) {
      if (!spanEntry || typeof spanEntry !== 'object') continue;
      const s = spanEntry as Record<string, unknown>;
      if (typeof s.text !== 'string') continue;
      spans.push({
        text: s.text,
        ...(s.bold ? { bold: true } : {}),
        ...(s.italic ? { italic: true } : {}),
      });
    }

    normalized.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : generateUuid(),
      size,
      spans: spans.length > 0 ? spans : [{ text: '' }],
    });
  }

  return normalized;
}

export function normalizeChecklistItems(raw: unknown, fallbackIso?: string): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const nowIso = fallbackIso ?? new Date().toISOString();
  const normalized: ChecklistItem[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    normalized.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : generateUuid(),
      text: typeof obj.text === 'string' ? obj.text : '',
      checked: Boolean(obj.checked),
      indent: obj.indent === 1 ? 1 : 0,
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt : nowIso,
    });
  }

  return normalized;
}

export function plainTextToRichTextBlocks(text: string): RichTextBlock[] {
  const lines = (text || '').replace(/\r\n/g, '\n').split('\n');
  if (lines.length === 0) return createEmptyRichTextDoc();
  return lines.map((line) => ({
    id: generateUuid(),
    size: 'md',
    spans: [{ text: line }],
  }));
}

export function richTextBlocksToPlainText(blocks: RichTextBlock[]): string {
  return blocks
    .map((block) => block.spans.map((span) => span.text).join(''))
    .join('\n')
    .replace(/\u00a0/g, ' ')
    .trimEnd();
}

const CHECKED_BULLET_PREFIX_REGEX =
  /^(?:[-–—*+•●○▪▫‣⁃]\s*)?(?:\[[xX]\]|[☑✓✔])\s*/;
const UNCHECKED_BULLET_PREFIX_REGEX =
  /^(?:[-–—](?:\s+|(?=\S)(?!\d))|[•●○▪▫‣⁃]\s*|[*+]\s+)(?:\[\s*\]\s*)?|^(?:\[\s*\]|☐)\s*/;
const BARE_BULLET_ONLY_REGEX = /^[-–—*+•●○▪▫‣⁃☐☑✓✔]+$/;

/**
 * Strips leading bullet / markdown-checkbox markers (e.g. `- `, `• `, `* `, `[ ] `, `[x] `)
 * from a single line when converting Text Mode into Checklist Mode.
 */
export function stripLeadingBullet(rawLine: string): {
  text: string;
  checked: boolean;
} {
  const trimmed = rawLine.replace(/\u00a0/g, ' ').trim();
  if (!trimmed || BARE_BULLET_ONLY_REGEX.test(trimmed)) {
    return { text: '', checked: false };
  }

  if (CHECKED_BULLET_PREFIX_REGEX.test(trimmed)) {
    const cleaned = trimmed.replace(CHECKED_BULLET_PREFIX_REGEX, '').trim();
    return { text: cleaned, checked: true };
  }

  const cleaned = trimmed.replace(UNCHECKED_BULLET_PREFIX_REGEX, '').trim();
  return { text: cleaned, checked: false };
}

/**
 * Splits comma-separated text lists (`"item 1, item 2"` or `"item 1,item2,item3"`)
 * into separate entries while preserving numeric thousands commas like `"1,500g"` or `"₱1,250"`.
 */
export function splitCommaSeparatedItems(line: string): string[] {
  const trimmed = line.replace(/\u00a0/g, ' ').trim();
  if (!trimmed) return [];
  if (!trimmed.includes(',')) return [trimmed];

  const parts: string[] = [];
  let current = '';

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === ',') {
      const before = current;
      const after = trimmed.slice(i + 1);
      const isThousandsComma = /\b\d+$/.test(before) && /^\d{3}(?!\d)/.test(after);
      if (!isThousandsComma) {
        const piece = current.trim();
        if (piece) parts.push(piece);
        current = '';
        continue;
      }
    }
    current += ch;
  }

  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Converts Text Mode rich blocks to Checklist items.
 * - Splits every RichTextBlock and embedded `\r?\n` into separate items.
 * - Splits comma-separated lists (with or without spaces) into individual items.
 * - Strips leading bullet markers (`-`, `•`, `*`, `–`, `—`, `[ ]`, etc.) so bullets
 *   are never duplicated beside checkboxes.
 */
export function richTextBlocksToChecklist(
  blocks: RichTextBlock[],
  fallbackPlainText?: string
): ChecklistItem[] {
  const nowIso = new Date().toISOString();
  const rawLines: { raw: string; trimmed: string; indented: boolean }[] = [];

  const pushRawLine = (line: string) => {
    const normalized = line.replace(/\u00a0/g, ' ');
    const trimmed = normalized.trim();
    if (!trimmed) return;
    const indented = /^(\t| {2,})/.test(normalized);
    rawLines.push({ raw: normalized, trimmed, indented });
  };

  if (blocks.length > 0) {
    for (const block of blocks) {
      const combined = block.spans.map((span) => span.text).join('');
      for (const line of combined.split(/\r?\n/)) {
        pushRawLine(line);
      }
    }
  } else if (fallbackPlainText) {
    for (const line of fallbackPlainText.split(/\r?\n/)) {
      pushRawLine(line);
    }
  }

  const parsedItems: { text: string; checked: boolean; indent: 0 | 1 }[] = [];
  for (const entry of rawLines) {
    const segments = splitCommaSeparatedItems(entry.trimmed);
    const isMultiComma = segments.length > 1;
    for (const segment of segments) {
      const stripped = stripLeadingBullet(segment);
      if (stripped.text) {
        const canBeIndented = !isMultiComma && entry.indented && parsedItems.length > 0;
        parsedItems.push({
          ...stripped,
          indent: canBeIndented ? 1 : 0,
        });
      }
    }
  }

  if (parsedItems.length === 0) {
    return [{ id: generateUuid(), text: '', checked: false, indent: 0, updatedAt: nowIso }];
  }

  return normalizeChecklistHierarchy(
    parsedItems.map(({ text, checked, indent }) => ({
      id: generateUuid(),
      text,
      checked,
      indent,
      updatedAt: nowIso,
    }))
  );
}

function detectCommaListStyle(blocks: RichTextBlock[]): {
  hasCommaItems: boolean;
  separator: ', ' | ',';
} {
  let commaWithSpace = 0;
  let commaWithoutSpace = 0;

  for (const block of blocks) {
    const combined = block.spans.map((span) => span.text).join('').replace(/\u00a0/g, ' ');
    for (const line of combined.split(/\r?\n/)) {
      const segments = splitCommaSeparatedItems(line);
      if (segments.length <= 1) continue;

      for (let i = 0; i < line.length; i += 1) {
        if (line[i] !== ',') continue;
        const before = line.slice(0, i);
        const after = line.slice(i + 1);
        const isThousandsComma = /\b\d+$/.test(before) && /^\d{3}(?!\d)/.test(after);
        if (isThousandsComma) continue;
        if (/^\s/.test(after)) commaWithSpace += 1;
        else commaWithoutSpace += 1;
      }
    }
  }

  const hasCommaItems = commaWithSpace + commaWithoutSpace > 0;
  return {
    hasCommaItems,
    separator: commaWithoutSpace > commaWithSpace ? ',' : ', ',
  };
}

/**
 * Converts Checklist items back to Text Mode rich blocks:
 * - If the note's previous Text Mode content was a comma-separated list, restores
 *   the exact previous text when unchanged (or re-joins edited items using the original
 *   `", "` vs `","` comma style).
 * - Otherwise ensures every item starts with a clean `"- "` bullet prefix (restoring
 *   `-` or adding it when absent).
 */
export function checklistToRichTextBlocks(
  items: ChecklistItem[],
  options?: { includeChecked?: boolean; previousTextDoc?: RichTextBlock[] }
): RichTextBlock[] {
  const includeChecked = options?.includeChecked ?? true;
  const filtered = items.filter((item) => {
    if (!includeChecked && item.checked) return false;
    return item.text.trim().length > 0;
  });

  if (filtered.length === 0) return createEmptyRichTextDoc();

  const hasAnyNested = filtered.some((item) => (item.indent ?? 0) === 1);
  const previousTextDoc = options?.previousTextDoc;
  if (!hasAnyNested && previousTextDoc && previousTextDoc.length > 0) {
    const commaStyle = detectCommaListStyle(previousTextDoc);
    if (commaStyle.hasCommaItems) {
      const originalParsed = richTextBlocksToChecklist(previousTextDoc).filter(
        (item) => item.text.trim().length > 0
      );
      const isUnchanged =
        originalParsed.length === filtered.length &&
        originalParsed.every(
          (orig, idx) => orig.text.trim() === (stripLeadingBullet(filtered[idx].text).text || filtered[idx].text.trim())
        );

      if (isUnchanged) {
        return previousTextDoc.map((block) => ({
          ...block,
          id: generateUuid(),
        }));
      }

      const cleanedItems = filtered.map(
        (item) => stripLeadingBullet(item.text).text || item.text.trim()
      );
      return [
        {
          id: generateUuid(),
          size: 'md',
          spans: [{ text: cleanedItems.join(commaStyle.separator) }],
        },
      ];
    }
  }

  return filtered.map((item) => {
    const cleanText = stripLeadingBullet(item.text).text || item.text.trim();
    const prefix = (item.indent ?? 0) === 1 ? '  - ' : '- ';
    return {
      id: generateUuid(),
      size: 'md',
      spans: [{ text: `${prefix}${cleanText}` }],
    };
  });
}

export function computeNotePlainText(
  mode: NoteMode,
  textDoc: RichTextBlock[],
  checklist: ChecklistItem[]
): string {
  if (mode === 'checklist') {
    return checklist
      .map((item) => item.text.trim())
      .filter(Boolean)
      .join('\n');
  }
  return richTextBlocksToPlainText(textDoc);
}

// ============================================================================
// Checklist Operations & Per-Item Conflict Merge
// ============================================================================

export function partitionChecklist(items: ChecklistItem[]): {
  unchecked: ChecklistItem[];
  checked: ChecklistItem[];
} {
  const unchecked: ChecklistItem[] = [];
  const checked: ChecklistItem[] = [];
  for (const item of items) {
    if (item.checked) checked.push(item);
    else unchecked.push(item);
  }
  return { unchecked, checked };
}

export function normalizeChecklistHierarchy(items: ChecklistItem[]): ChecklistItem[] {
  let seenUnchecked = false;
  return items.map((item) => {
    if (!item.checked) {
      if (!seenUnchecked) {
        seenUnchecked = true;
        if ((item.indent ?? 0) === 1) {
          return { ...item, indent: 0 };
        }
      }
    }
    return item;
  });
}

export function getChecklistGroupIndices(list: ChecklistItem[], startIndex: number): number[] {
  const item = list[startIndex];
  if (!item) return [];
  const indices = [startIndex];
  if ((item.indent ?? 0) === 0) {
    let j = startIndex + 1;
    while (j < list.length && (list[j].indent ?? 0) === 1) {
      indices.push(j);
      j += 1;
    }
  }
  return indices;
}

export function hasChecklistChildren(list: ChecklistItem[], index: number): boolean {
  return (list[index]?.indent ?? 0) === 0 && (list[index + 1]?.indent ?? 0) === 1;
}

export function setChecklistItemIndent(
  items: ChecklistItem[],
  itemId: string,
  nextIndent: 0 | 1
): { items: ChecklistItem[]; changed: boolean } {
  const { unchecked, checked } = partitionChecklist(items);
  const idx = unchecked.findIndex((i) => i.id === itemId);
  if (idx < 0) return { items, changed: false };
  const target = unchecked[idx];
  if ((target.indent ?? 0) === nextIndent) return { items, changed: false };

  if (nextIndent === 1) {
    // Row 0 cannot nest; a parent that already has children cannot nest a second level deep
    if (idx === 0 || hasChecklistChildren(unchecked, idx)) {
      return { items, changed: false };
    }
  }

  const nowIso = new Date().toISOString();
  const nextUnchecked = [...unchecked];
  const updatedItem: ChecklistItem = { ...target, indent: nextIndent, updatedAt: nowIso };

  // When unindenting a nested item that has more nested siblings below it,
  // move it DOWN directly below the last nested sibling so it doesn't hijack them.
  if (nextIndent === 0 && (unchecked[idx + 1]?.indent ?? 0) === 1) {
    let lastChildIdx = idx;
    while (
      lastChildIdx + 1 < unchecked.length &&
      (unchecked[lastChildIdx + 1]?.indent ?? 0) === 1
    ) {
      lastChildIdx += 1;
    }
    nextUnchecked.splice(idx, 1);
    nextUnchecked.splice(lastChildIdx, 0, updatedItem);
  } else {
    nextUnchecked[idx] = updatedItem;
  }

  return {
    items: normalizeChecklistHierarchy([...nextUnchecked, ...checked]),
    changed: true,
  };
}

export function moveChecklistItemOrGroupInUnchecked(
  items: ChecklistItem[],
  itemId: string,
  direction: -1 | 1
): { items: ChecklistItem[]; moved: boolean; crossedItemIds: string[] } {
  const { unchecked, checked } = partitionChecklist(items);
  const idx = unchecked.findIndex((i) => i.id === itemId);
  if (idx < 0) return { items, moved: false, crossedItemIds: [] };

  const groupIndices = getChecklistGroupIndices(unchecked, idx);
  const groupStart = groupIndices[0];
  const groupLen = groupIndices.length;
  const isParentBlock = (unchecked[groupStart].indent ?? 0) === 0 && groupLen > 1;
  const nowIso = new Date().toISOString();

  const applySingleItemIndentAt = (list: ChecklistItem[], insertAt: number): ChecklistItem[] => {
    if (isParentBlock || list.length === 0 || insertAt < 0 || insertAt >= list.length) {
      return list;
    }
    const prevIsNested = insertAt > 0 && (list[insertAt - 1]?.indent ?? 0) === 1;
    const nextIsNested = (list[insertAt + 1]?.indent ?? 0) === 1;

    // Join nested items when moved inside/beside a nested group;
    // automatically unindent to top-level when dragged out into unnested items or Row 0.
    const resolvedIndent: 0 | 1 =
      insertAt === 0 ? 0 : nextIsNested || prevIsNested ? 1 : 0;

    if ((list[insertAt].indent ?? 0) === resolvedIndent) {
      return list;
    }
    const updated = [...list];
    updated[insertAt] = { ...updated[insertAt], indent: resolvedIndent, updatedAt: nowIso };
    return updated;
  };

  if (direction < 0) {
    if (groupStart === 0) return { items, moved: false, crossedItemIds: [] };
    let targetInsertIdx = groupStart - 1;
    if (isParentBlock) {
      // Leap cleanly over the entire parent+children group above
      while (targetInsertIdx > 0 && (unchecked[targetInsertIdx].indent ?? 0) === 1) {
        targetInsertIdx -= 1;
      }
    }
    const crossedItemIds = unchecked.slice(targetInsertIdx, groupStart).map((it) => it.id);
    const nextUnchecked = [...unchecked];
    const block = nextUnchecked
      .splice(groupStart, groupLen)
      .map((it) => ({ ...it, updatedAt: nowIso }));
    nextUnchecked.splice(targetInsertIdx, 0, ...block);
    const resolvedUnchecked = applySingleItemIndentAt(nextUnchecked, targetInsertIdx);
    return {
      items: normalizeChecklistHierarchy([...resolvedUnchecked, ...checked]),
      moved: true,
      crossedItemIds,
    };
  }

  const groupEnd = groupStart + groupLen - 1;
  if (groupEnd >= unchecked.length - 1) return { items, moved: false, crossedItemIds: [] };
  let nextSiblingEnd = groupEnd + 1;
  if (isParentBlock) {
    // Leap cleanly past the entire parent+children group below
    while (
      nextSiblingEnd + 1 < unchecked.length &&
      (unchecked[nextSiblingEnd + 1].indent ?? 0) === 1
    ) {
      nextSiblingEnd += 1;
    }
  }
  const crossedItemIds = unchecked.slice(groupEnd + 1, nextSiblingEnd + 1).map((it) => it.id);
  const nextUnchecked = [...unchecked];
  const block = nextUnchecked
    .splice(groupStart, groupLen)
    .map((it) => ({ ...it, updatedAt: nowIso }));
  const insertAt = nextSiblingEnd - groupLen + 1;
  nextUnchecked.splice(insertAt, 0, ...block);
  const resolvedUnchecked = applySingleItemIndentAt(nextUnchecked, insertAt);
  return {
    items: normalizeChecklistHierarchy([...resolvedUnchecked, ...checked]),
    moved: true,
    crossedItemIds,
  };
}

export function deleteChecklistItemSafely(items: ChecklistItem[], itemId: string): ChecklistItem[] {
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx < 0) return items;
  const target = items[idx];
  const nowIso = new Date().toISOString();
  const next = [...items];

  // Deleting a parent promotes its direct children to top-level instead of deleting them
  if ((target.indent ?? 0) === 0) {
    let j = idx + 1;
    while (j < next.length && (next[j].indent ?? 0) === 1) {
      next[j] = { ...next[j], indent: 0, updatedAt: nowIso };
      j += 1;
    }
  }

  next.splice(idx, 1);
  return normalizeChecklistHierarchy(next);
}

export function toggleChecklistItem(items: ChecklistItem[], itemId: string): ChecklistItem[] {
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx < 0) return items;

  const target = items[idx];
  const nextChecked = !target.checked;
  const nowIso = new Date().toISOString();
  const idsToToggle = new Set<string>([target.id]);

  // Toggling a parent cascades to its direct nested children of the same checked state
  if ((target.indent ?? 0) === 0) {
    for (let j = idx + 1; j < items.length; j += 1) {
      const candidate = items[j];
      if ((candidate.indent ?? 0) === 0) break;
      if (candidate.checked === target.checked) {
        idsToToggle.add(candidate.id);
      }
    }
  }

  return normalizeChecklistHierarchy(
    items.map((item) =>
      idsToToggle.has(item.id) ? { ...item, checked: nextChecked, updatedAt: nowIso } : item
    )
  );
}

export function reorderUncheckedChecklistItems(
  items: ChecklistItem[],
  fromIndex: number,
  toIndex: number
): ChecklistItem[] {
  const { unchecked, checked } = partitionChecklist(items);
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= unchecked.length ||
    toIndex >= unchecked.length ||
    fromIndex === toIndex
  ) {
    return items;
  }

  const nextUnchecked = [...unchecked];
  const [moved] = nextUnchecked.splice(fromIndex, 1);
  nextUnchecked.splice(toIndex, 0, { ...moved, updatedAt: new Date().toISOString() });
  return [...nextUnchecked, ...checked];
}

export function uncheckAllChecklistItems(items: ChecklistItem[]): ChecklistItem[] {
  const nowIso = new Date().toISOString();
  return items.map((item) =>
    item.checked ? { ...item, checked: false, updatedAt: nowIso } : item
  );
}

export function deleteCheckedChecklistItems(items: ChecklistItem[]): ChecklistItem[] {
  return items.filter((item) => !item.checked);
}

/**
 * Per-item checklist conflict merger.
 * When two collaborators edit a shared checklist offline, preserves items added
 * on either side and resolves same-ID edits using the newer item `updatedAt`.
 */
export function mergeChecklistItems(
  localItems: ChecklistItem[],
  remoteItems: ChecklistItem[],
  options?: { deletedIds?: Set<string> }
): ChecklistItem[] {
  const deletedIds = options?.deletedIds;
  const localById = new Map(localItems.map((item) => [item.id, item]));
  const merged: ChecklistItem[] = [];
  const seen = new Set<string>();

  for (const remote of remoteItems) {
    if (deletedIds?.has(remote.id)) continue;
    const local = localById.get(remote.id);
    seen.add(remote.id);
    if (!local) {
      merged.push(remote);
      continue;
    }
    const localTs = Date.parse(local.updatedAt) || 0;
    const remoteTs = Date.parse(remote.updatedAt) || 0;
    merged.push(localTs > remoteTs ? local : remote);
  }

  for (const local of localItems) {
    if (seen.has(local.id) || deletedIds?.has(local.id)) continue;
    merged.push(local);
  }

  return merged;
}

// ============================================================================
// Ownership, Collaboration, Filtering, Sorting & Masonry Layout
// ============================================================================

export function isNoteOwner(note: Pick<NoteItem, 'myRole'>): boolean {
  return note.myRole === 'owner';
}

export function canEditNote(note: Pick<NoteItem, 'myRole' | 'status'>): boolean {
  return note.status !== 'trashed' && (note.myRole === 'owner' || note.myRole === 'editor');
}

export function isNoteCollaborative(note: Pick<NoteItem, 'myRole' | 'collaborators'>): boolean {
  return note.myRole !== 'owner' || note.collaborators.length > 0;
}

export function getAcceptedCollaborators(collaborators: NoteCollaborator[]): NoteCollaborator[] {
  return collaborators.filter((c) => c.inviteStatus === 'accepted');
}

export function filterNotes(
  notes: NoteItem[],
  params: {
    navView: NotesNavView;
    quickLabelId: string; // 'all' | 'shared' | labelId
    searchQuery: string;
    labels: NoteLabel[];
  }
): NoteItem[] {
  const { navView, quickLabelId, searchQuery, labels } = params;
  const q = searchQuery.trim().toLowerCase();
  const labelNameById = new Map(labels.map((l) => [l.id, l.name.toLowerCase()]));

  return notes.filter((note) => {
    if (navView === 'invites') return false;
    if (navView === 'trash') {
      if (note.status !== 'trashed') return false;
    } else if (navView === 'archive') {
      if (note.status !== 'archived') return false;
    } else if (navView === 'shared') {
      if (note.status !== 'active' || !isNoteCollaborative(note)) return false;
    } else if (navView.startsWith('label:')) {
      const targetLabelId = navView.slice(6);
      if (note.status !== 'active' || !note.labelIds.includes(targetLabelId)) return false;
    } else {
      // 'all'
      if (note.status !== 'active') return false;
      if (quickLabelId === 'shared') {
        if (!isNoteCollaborative(note)) return false;
      } else if (quickLabelId !== 'all') {
        if (!note.labelIds.includes(quickLabelId)) return false;
      }
    }

    if (!q) return true;

    const labelText = note.labelIds.map((id) => labelNameById.get(id) ?? '').join(' ');
    const collabText = [
      note.ownerName,
      note.ownerEmail,
      ...note.collaborators.map((c) => `${c.displayName} ${c.email}`),
    ].join(' ');
    const bodyText =
      note.mode === 'checklist'
        ? note.checklist.map((item) => item.text).join(' ')
        : note.plainText || richTextBlocksToPlainText(note.textDoc);

    const haystack = `${note.title} ${bodyText} ${labelText} ${collabText}`.toLowerCase();
    return haystack.includes(q);
  });
}

export function sortNotes(notes: NoteItem[], sortBy: NoteSortOption): NoteItem[] {
  return [...notes].sort((a, b) => {
    if (sortBy === 'modified') {
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    }
    if (sortBy === 'created') {
      return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    }
    // 'default': sortOrder ascending, then newest updatedAt first
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });
}

export function splitPinnedNotes(notes: NoteItem[]): {
  pinned: NoteItem[];
  others: NoteItem[];
} {
  const pinned: NoteItem[] = [];
  const others: NoteItem[] = [];
  for (const note of notes) {
    if (note.isPinned && note.status === 'active') pinned.push(note);
    else others.push(note);
  }
  return { pinned, others };
}

export function estimateNoteCardHeight(note: NoteItem): number {
  let weight = 80;
  if (note.title.trim()) weight += 28;
  if (note.mode === 'checklist') {
    const visibleItems = Math.min(note.checklist.filter((i) => !i.checked).length, 5);
    const hasChecked = note.checklist.some((i) => i.checked);
    weight += visibleItems * 24 + (hasChecked ? 22 : 0);
  } else {
    const charCount = Math.min(note.plainText.length, 220);
    weight += Math.ceil(charCount / 28) * 20;
  }
  if (note.labelIds.length > 0) weight += 26;
  if (isNoteCollaborative(note)) weight += 26;
  if (note.status === 'trashed') weight += 44;
  return weight;
}

/**
 * Estimates relative card height and balances notes into 2 staggered columns
 * so the 2-column Masonry Grid stays visually even without layout jank.
 */
export function distributeMasonryColumns(notes: NoteItem[]): {
  left: NoteItem[];
  right: NoteItem[];
} {
  const left: NoteItem[] = [];
  const right: NoteItem[] = [];
  let leftHeight = 0;
  let rightHeight = 0;

  for (const note of notes) {
    const weight = estimateNoteCardHeight(note);

    if (leftHeight <= rightHeight) {
      left.push(note);
      leftHeight += weight;
    } else {
      right.push(note);
      rightHeight += weight;
    }
  }

  return { left, right };
}

/**
 * Computes minimal `sortOrder` updates to apply a drag-reordered visible list
 * while preserving the relative slots of hidden/filtered notes.
 * If notes currently have tied `sortOrder` values or the user is dragging while
 * sorted by `modified`/`created`, freezes the current visual order as baseline first.
 */
export function computeReorderedNoteSortOrders(
  allNotes: NoteItem[],
  orderedVisibleIds: string[],
  currentSortBy: NoteSortOption
): Map<string, number> {
  const noteById = new Map(allNotes.map((n) => [n.id, n]));
  const existingVisible = orderedVisibleIds
    .map((id) => noteById.get(id))
    .filter((n): n is NoteItem => Boolean(n));

  if (existingVisible.length <= 1) {
    return new Map();
  }

  const existingSortOrders = existingVisible.map((n) => n.sortOrder);
  const hasUniqueSlots = new Set(existingSortOrders).size === existingSortOrders.length;
  const updates = new Map<string, number>();

  if (currentSortBy === 'default' && hasUniqueSlots) {
    const sortedSlots = [...existingSortOrders].sort((a, b) => a - b);
    existingVisible.forEach((note, idx) => {
      const targetOrder = sortedSlots[idx];
      if (note.sortOrder !== targetOrder) {
        updates.set(note.id, targetOrder);
      }
    });
    return updates;
  }

  const baselineNotes = sortNotes(allNotes, currentSortBy);
  const baselineRankById = new Map<string, number>();
  baselineNotes.forEach((note, idx) => {
    baselineRankById.set(note.id, idx);
  });

  const visibleSlots = existingVisible
    .map((n) => baselineRankById.get(n.id) ?? 0)
    .sort((a, b) => a - b);

  const finalRankById = new Map(baselineRankById);
  existingVisible.forEach((note, idx) => {
    finalRankById.set(note.id, visibleSlots[idx]);
  });

  for (const note of allNotes) {
    const targetOrder = finalRankById.get(note.id);
    if (targetOrder !== undefined && note.sortOrder !== targetOrder) {
      updates.set(note.id, targetOrder);
    }
  }

  return updates;
}

// ============================================================================
// 30-Day Trash Retention Helpers
// ============================================================================

export function getTrashDaysRemaining(trashedAt: string | null, nowMs = Date.now()): number {
  if (!trashedAt) return TRASH_RETENTION_DAYS;
  const trashedMs = Date.parse(trashedAt);
  if (Number.isNaN(trashedMs)) return TRASH_RETENTION_DAYS;
  const elapsedMs = Math.max(0, nowMs - trashedMs);
  const remainingMs = TRASH_RETENTION_MS - elapsedMs;
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

export function isTrashExpired(trashedAt: string | null, nowMs = Date.now()): boolean {
  if (!trashedAt) return false;
  const trashedMs = Date.parse(trashedAt);
  if (Number.isNaN(trashedMs)) return false;
  return nowMs - trashedMs >= TRASH_RETENTION_MS;
}

export function purgeExpiredLocalTrash(
  notes: NoteItem[],
  nowMs = Date.now()
): { remaining: NoteItem[]; purgedIds: string[] } {
  const remaining: NoteItem[] = [];
  const purgedIds: string[] = [];

  for (const note of notes) {
    if (note.status === 'trashed' && isTrashExpired(note.trashedAt, nowMs)) {
      purgedIds.push(note.id);
    } else {
      remaining.push(note);
    }
  }

  return { remaining, purgedIds };
}

// ============================================================================
// QR, Deep-Link & Remote Short-Code Parser (SHR-XXXXXX / INV-XXXXXX)
// ============================================================================

const SHARE_URL_REGEX =
  /^(?:price-checker(?:-(?:dev|alpha))?:\/\/|https?:\/\/[^/\s]+\/)notes\/share\/([A-Za-z0-9_-]{4,32})(?:[/?#].*)?$/i;
const COLLAB_URL_REGEX =
  /^(?:price-checker(?:-(?:dev|alpha))?:\/\/|https?:\/\/[^/\s]+\/)notes\/collab\/([A-Za-z0-9_-]{4,32})(?:[/?#].*)?$/i;
const BARE_SHARE_CODE_REGEX = /^(SHR-[A-Z0-9]{6,24})$/i;
const BARE_COLLAB_CODE_REGEX = /^(INV-[A-Z0-9]{6,24})$/i;

/**
 * Parses a QR payload, deep link, or remote short code pasted by the user.
 * Returns `null` for ordinary product barcodes (EAN/UPC/Code128) so the main
 * Scanner tab continues normal product lookup untouched.
 */
export function parseListsNotesLinkOrCode(raw: string): ParsedNotesLink {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  const shareUrlMatch = trimmed.match(SHARE_URL_REGEX);
  if (shareUrlMatch?.[1]) {
    return { kind: 'share', token: shareUrlMatch[1].toUpperCase() };
  }

  const collabUrlMatch = trimmed.match(COLLAB_URL_REGEX);
  if (collabUrlMatch?.[1]) {
    return { kind: 'collab', token: collabUrlMatch[1].toUpperCase() };
  }

  const bareShareMatch = trimmed.match(BARE_SHARE_CODE_REGEX);
  if (bareShareMatch?.[1]) {
    return { kind: 'share', token: bareShareMatch[1].toUpperCase() };
  }

  const bareCollabMatch = trimmed.match(BARE_COLLAB_CODE_REGEX);
  if (bareCollabMatch?.[1]) {
    return { kind: 'collab', token: bareCollabMatch[1].toUpperCase() };
  }

  return null;
}

export function buildShareDeepLink(token: string, scheme = 'price-checker'): string {
  const normalizedScheme = scheme.trim() || 'price-checker';
  return `${normalizedScheme}://notes/share/${token.trim().toUpperCase()}`;
}

export function buildCollabInviteDeepLink(token: string, scheme = 'price-checker'): string {
  const normalizedScheme = scheme.trim() || 'price-checker';
  return `${normalizedScheme}://notes/collab/${token.trim().toUpperCase()}`;
}

// ============================================================================
// Plain-Text Share & Portable JSON Backup Serialization / Validation
// ============================================================================

export function formatNoteAsPlainText(note: Pick<NoteItem, 'title' | 'mode' | 'textDoc' | 'plainText' | 'checklist'>): string {
  const lines: string[] = [];
  if (note.title.trim()) {
    lines.push(note.title.trim());
    lines.push('');
  }

  if (note.mode === 'checklist') {
    const { unchecked, checked } = partitionChecklist(note.checklist);
    for (const item of unchecked) {
      if (item.text.trim()) lines.push(`[ ] ${item.text.trim()}`);
    }
    if (checked.length > 0 && unchecked.length > 0) {
      lines.push('');
    }
    for (const item of checked) {
      if (item.text.trim()) lines.push(`[x] ${item.text.trim()}`);
    }
  } else {
    const body = note.plainText || richTextBlocksToPlainText(note.textDoc);
    if (body.trim()) lines.push(body.trim());
  }

  return lines.join('\n').trim();
}

export function serializeNotesBackup(notes: NoteItem[], labels: NoteLabel[]): string {
  const payload: NotesBackupFile = {
    schemaVersion: 1,
    app: 'price-checker',
    exportedAt: new Date().toISOString(),
    labels: labels.map<NotesBackupLabel>((label) => ({
      id: label.id,
      name: label.name,
      sortOrder: label.sortOrder,
    })),
    notes: notes.map<NotesBackupNote>((note) => ({
      id: note.id,
      title: note.title,
      mode: note.mode,
      textDoc: note.textDoc,
      plainText: note.plainText,
      checklist: note.checklist,
      color: note.color,
      isPinned: note.isPinned,
      status: note.status,
      trashedAt: note.trashedAt,
      labelIds: note.labelIds,
      sortOrder: note.sortOrder,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

export function parseNotesBackup(rawJson: string): {
  labels: NotesBackupLabel[];
  notes: NotesBackupNote[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Could not parse backup file. Please select a valid JSON backup.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup format.');
  }

  const root = parsed as Record<string, unknown>;
  if (!Array.isArray(root.notes)) {
    throw new Error('Backup file is missing a valid notes list.');
  }

  const nowIso = new Date().toISOString();
  const labels: NotesBackupLabel[] = [];
  if (Array.isArray(root.labels)) {
    for (const rawLabel of root.labels) {
      if (!rawLabel || typeof rawLabel !== 'object') continue;
      const obj = rawLabel as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      if (!name) continue;
      labels.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : generateUuid(),
        name: name.slice(0, 60),
        sortOrder: typeof obj.sortOrder === 'number' ? obj.sortOrder : labels.length,
      });
    }
  }

  const notes: NotesBackupNote[] = [];
  for (const rawNote of root.notes) {
    if (!rawNote || typeof rawNote !== 'object') continue;
    const obj = rawNote as Record<string, unknown>;
    const mode: NoteMode = obj.mode === 'checklist' ? 'checklist' : 'text';
    const status: NoteStatus =
      obj.status === 'archived' || obj.status === 'trashed' ? obj.status : 'active';
    const textDoc = normalizeRichTextBlocks(obj.textDoc);
    const checklist = normalizeChecklistItems(obj.checklist, nowIso);
    const rawPlainText = typeof obj.plainText === 'string' ? obj.plainText : '';
    const effectiveTextDoc =
      textDoc.length > 0
        ? textDoc
        : rawPlainText
          ? plainTextToRichTextBlocks(rawPlainText)
          : createEmptyRichTextDoc();
    const plainText = computeNotePlainText(mode, effectiveTextDoc, checklist);

    notes.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : generateUuid(),
      title: typeof obj.title === 'string' ? obj.title : '',
      mode,
      textDoc: effectiveTextDoc,
      plainText,
      checklist,
      color: normalizeNoteColorId(obj.color),
      isPinned: Boolean(obj.isPinned) && status === 'active',
      status,
      trashedAt:
        status === 'trashed'
          ? typeof obj.trashedAt === 'string' && obj.trashedAt
            ? obj.trashedAt
            : nowIso
          : null,
      labelIds: Array.isArray(obj.labelIds)
        ? obj.labelIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        : [],
      sortOrder: typeof obj.sortOrder === 'number' ? obj.sortOrder : notes.length,
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt : nowIso,
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt : nowIso,
    });
  }

  return { labels, notes };
}

// ============================================================================
// Avatar & Initials Helpers
// ============================================================================

export function getCollaboratorInitials(nameOrEmail: string): string {
  const trimmed = (nameOrEmail || '').trim();
  if (!trimmed) return '?';
  const clean = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function getAvatarColorForKey(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

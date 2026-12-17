import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { NoteItem, NoteLabel, NotesBackupLabel, NotesBackupNote } from '@/data/notes-types';
import { parseNotesBackup, serializeNotesBackup } from '@/lib/notes-helpers';

export async function exportNotesBackupFile(
  notes: NoteItem[],
  labels: NoteLabel[]
): Promise<{ fileName: string }> {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `lists-notes-backup-${dateStamp}.json`;
  const jsonContent = serializeNotesBackup(notes, labels);

  if (Platform.OS === 'web') {
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
    return { fileName };
  }

  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  file.write(jsonContent);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Export Lists & Notes Backup',
    UTI: 'public.json',
  });

  return { fileName };
}

export async function pickAndParseNotesBackupFile(): Promise<{
  fileName: string;
  labels: NotesBackupLabel[];
  notes: NotesBackupNote[];
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  let rawJson: string;

  if (Platform.OS === 'web') {
    const response = await fetch(asset.uri);
    rawJson = await response.text();
  } else {
    const pickedFile = new File(asset.uri);
    rawJson = await pickedFile.text();
  }

  const parsed = parseNotesBackup(rawJson);
  return {
    fileName: asset.name || 'backup.json',
    labels: parsed.labels,
    notes: parsed.notes,
  };
}

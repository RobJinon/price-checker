import * as Haptics from 'expo-haptics';
import { Download, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import {
  exportNotesBackupFile,
  pickAndParseNotesBackupFile,
} from '@/services/notes-backup';

type BackupImportExportDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function BackupImportExportDialog({ open, onClose }: BackupImportExportDialogProps) {
  const { colors } = useAppTheme();
  const { showAlert } = useAlertDialog();
  const { notes, labels, importBackupData } = useNotes();

  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const handleExport = async () => {
    if (isExporting || isImporting) return;
    setIsExporting(true);
    try {
      const { fileName } = await exportNotesBackupFile(notes, labels);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
      showAlert({
        title: 'Backup Ready',
        description: `Exported ${notes.length} note${notes.length === 1 ? '' : 's'} and ${
          labels.length
        } label${labels.length === 1 ? '' : 's'} to ${fileName}.`,
      });
    } catch (error) {
      showAlert({
        title: 'Export Failed',
        description:
          error instanceof Error ? error.message : 'Could not export backup file.',
        destructive: true,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImport = async () => {
    if (isExporting || isImporting) return;
    setIsImporting(true);
    try {
      const picked = await pickAndParseNotesBackupFile();
      if (!picked) return;

      const { importedNotes, importedLabels } = importBackupData({
        labels: picked.labels,
        notes: picked.notes,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
      showAlert({
        title: 'Backup Imported',
        description: `Imported ${importedNotes} list${
          importedNotes === 1 ? '' : 's'
        } and ${importedLabels} new label${importedLabels === 1 ? '' : 's'} from ${
          picked.fileName
        }.`,
      });
    } catch (error) {
      showAlert({
        title: 'Import Failed',
        description:
          error instanceof Error ? error.message : 'Could not import that backup file.',
        destructive: true,
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isExporting && !isImporting) onClose();
      }}
    >
      <DialogContent className="w-[92vw] max-w-md rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle>Export &amp; Import Backup</DialogTitle>
          <DialogDescription>
            Portable JSON backups work offline for both Approved and Local-Only accounts.
          </DialogDescription>
        </DialogHeader>

        <View className="gap-3">
          {/* Export Section */}
          <View className="gap-2.5 rounded-2xl border border-border bg-secondary/40 p-3.5">
            <Text className="text-sm font-bold text-foreground">Export Backup (.json)</Text>
            <Text className="text-xs leading-4 text-muted-foreground">
              Saves all {notes.length} list{notes.length === 1 ? '' : 's'} &amp; note
              {notes.length === 1 ? '' : 's'} and {labels.length} label
              {labels.length === 1 ? '' : 's'} into a versioned JSON file.
            </Text>
            <Button
              disabled={isExporting || isImporting}
              onPress={() => void handleExport()}
              className="rounded-xl"
            >
              {isExporting ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <>
                  <Icon as={Download} className="size-4" />
                  <Text>Export Backup JSON</Text>
                </>
              )}
            </Button>
          </View>

          {/* Import Section */}
          <View className="gap-2.5 rounded-2xl border border-border bg-secondary/40 p-3.5">
            <Text className="text-sm font-bold text-foreground">Import Backup File</Text>
            <Text className="text-xs leading-4 text-muted-foreground">
              Adds lists and labels from a previously exported Price Checker JSON backup without
              overwriting your existing notes.
            </Text>
            <Button
              variant="outline"
              disabled={isExporting || isImporting}
              onPress={() => void handleImport()}
              className="rounded-xl"
            >
              {isImporting ? (
                <ActivityIndicator size="small" color={colors.brandText} />
              ) : (
                <>
                  <Icon as={Upload} className="size-4" />
                  <Text>Choose Backup File (.json)</Text>
                </>
              )}
            </Button>
          </View>
        </View>
      </DialogContent>
    </Dialog>
  );
}

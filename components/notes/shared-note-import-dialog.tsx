import * as Haptics from 'expo-haptics';
import { CheckCircle2, Download, Lock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { resolveNoteColorSurface } from '@/constants/note-colors';
import { useAuth } from '@/context/auth-context';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import { NoteItem, SharedNotePreview } from '@/data/notes-types';
import { partitionChecklist } from '@/lib/notes-helpers';

type SharedNoteImportDialogProps = {
  token: string | null;
  sourceLabel?: string;
  onClose: () => void;
  onImported?: (note: NoteItem) => void;
};

export function SharedNoteImportDialog({
  token,
  sourceLabel = 'Share Link',
  onClose,
  onImported,
}: SharedNoteImportDialogProps) {
  const { isDark, colors, preferences } = useAppTheme();
  const { openAuthPrompt } = useAuth();
  const { canSyncCloud, previewSharedNote, importSharedNoteSnapshot } = useNotes();

  const [preview, setPreview] = useState<SharedNotePreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setPreview(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (!canSyncCloud) {
      setPreview(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setErrorMessage(null);
    setPreview(null);

    void previewSharedNote(token)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'This share link or code is invalid, expired, or revoked.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, canSyncCloud, previewSharedNote]);

  const handleImport = () => {
    if (!preview) return;
    const created = importSharedNoteSnapshot(preview.snapshot, ' (Copy)');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onClose();
    onImported?.(created);
  };

  const surface = preview
    ? resolveNoteColorSurface(preview.snapshot.color, {
        isDark,
        surfaceStyle: preferences.surfaceStyle,
        cardColor: colors.card,
        borderColor: colors.border,
      })
    : { bg: colors.card, border: colors.border };

  const previewItems = preview
    ? partitionChecklist(preview.snapshot.checklist).unchecked.slice(0, 4)
    : [];

  return (
    <Dialog
      open={Boolean(token)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-[92vw] max-w-md rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle>Shared List Copy</DialogTitle>
          <DialogDescription>Detected via {sourceLabel}</DialogDescription>
        </DialogHeader>

        {!canSyncCloud ? (
          <View className="items-center gap-2.5 py-4">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15">
              <Lock size={22} color="#f59e0b" />
            </View>
            <Text className="text-center text-sm text-foreground">
              Approved Account Required
            </Text>
            <Text className="text-center text-xs leading-5 text-muted-foreground">
              Sign in with an approved Price Checker account to import cloud share links or QR
              codes.
            </Text>
            <Button
              onPress={() => {
                onClose();
                openAuthPrompt('import cloud share links and QR codes');
              }}
              className="mt-1 rounded-xl px-5"
            >
              <Text>Sign In / Check Status</Text>
            </Button>
          </View>
        ) : isLoading ? (
          <View className="items-center justify-center py-10">
            <ActivityIndicator size="large" color={colors.primary} />
            <Text className="mt-3 text-xs text-muted-foreground">
              Looking up share code {token}...
            </Text>
          </View>
        ) : errorMessage ? (
          <View className="gap-3 py-2">
            <View className="rounded-xl bg-destructive/15 p-3">
              <Text className="text-xs text-destructive">{errorMessage}</Text>
            </View>
            <Button variant="secondary" onPress={onClose} className="rounded-xl">
              <Text>Close</Text>
            </Button>
          </View>
        ) : preview ? (
          <View className="gap-3.5">
            <View className="flex-row items-center gap-1.5">
              <CheckCircle2 size={15} color="#10b981" />
              <Text className="text-xs text-muted-foreground">
                Shared by {preview.ownerDisplayName} • Independent copy
              </Text>
            </View>

            <View
              style={{ backgroundColor: surface.bg, borderColor: surface.border }}
              className="gap-1.5 rounded-2xl border p-3.5"
            >
              <Text className="text-sm font-bold text-foreground">
                {preview.snapshot.title.trim() || 'Shared List'}
              </Text>
              {preview.snapshot.mode === 'checklist' ? (
                previewItems.length > 0 ? (
                  previewItems.map((item) => (
                    <Text key={item.id} className="text-xs text-foreground" numberOfLines={1}>
                      ☐ {item.text}
                    </Text>
                  ))
                ) : (
                  <Text className="text-xs italic text-muted-foreground">Checklist</Text>
                )
              ) : (
                <Text className="text-xs leading-4 text-muted-foreground" numberOfLines={4}>
                  {preview.snapshot.plainText || 'Empty note'}
                </Text>
              )}
            </View>

            <DialogFooter className="flex-row gap-2">
              <Button variant="outline" onPress={onClose} className="flex-1 rounded-xl">
                <Text>Cancel</Text>
              </Button>
              <Button onPress={handleImport} className="flex-1 rounded-xl">
                <Icon as={Download} className="size-4" />
                <Text>Import Copy</Text>
              </Button>
            </DialogFooter>
          </View>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

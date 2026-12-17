import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Check, Copy, FileText, Lock, RefreshCw, Share2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, View } from 'react-native';

import { NoteQrCode, resolveActiveAppScheme } from '@/components/notes/note-qr-code';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/context/auth-context';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import { NoteItem } from '@/data/notes-types';
import { buildShareDeepLink, formatNoteAsPlainText } from '@/lib/notes-helpers';

type ShareNoteDialogProps = {
  note: NoteItem | null;
  open: boolean;
  onClose: () => void;
};

export function ShareNoteDialog({ note, open, onClose }: ShareNoteDialogProps) {
  const { colors } = useAppTheme();
  const { openAuthPrompt } = useAuth();
  const { canSyncCloud, isOnline, createShareLink } = useNotes();

  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | 'text' | null>(null);

  const generateLink = useCallback(
    async (noteId: string) => {
      if (!canSyncCloud || !isOnline) return;
      setIsGenerating(true);
      setErrorMessage(null);
      try {
        const created = await createShareLink(noteId);
        const scheme = resolveActiveAppScheme();
        setShareToken(created.token);
        setShareLink(buildShareDeepLink(created.token, scheme));
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Could not generate a cloud share link.'
        );
      } finally {
        setIsGenerating(false);
      }
    },
    [canSyncCloud, createShareLink, isOnline]
  );

  useEffect(() => {
    if (!open || !note) {
      setShareToken(null);
      setShareLink(null);
      setErrorMessage(null);
      setCopiedTarget(null);
      return;
    }

    if (canSyncCloud && isOnline) {
      void generateLink(note.id);
    }
  }, [open, note, canSyncCloud, isOnline, generateLink]);

  if (!note) return null;

  const noteTitle = note.title.trim() || 'Untitled list';

  const handleCopy = async (value: string, target: 'code' | 'link' | 'text') => {
    await Clipboard.setStringAsync(value);
    setCopiedTarget(target);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => {
      setCopiedTarget((prev) => (prev === target ? null : prev));
    }, 1800);
  };

  const handleShareSnapshot = async () => {
    if (!shareToken || !shareLink) return;
    try {
      await Share.share({
        message: `Here is a copy of "${noteTitle}" from Price Checker!\n\nCode: ${shareToken}\nLink: ${shareLink}`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleSharePlainText = async () => {
    const plain = formatNoteAsPlainText(note) || noteTitle;
    try {
      await Share.share({ message: plain });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-[92vw] max-w-md rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle>Share Copy</DialogTitle>
          <DialogDescription>
            Sends an independent snapshot copy — edits won&apos;t affect your original list.
          </DialogDescription>
        </DialogHeader>

        <ScrollView
          className="max-h-[460px]"
          contentContainerClassName="gap-3.5 pb-1"
          showsVerticalScrollIndicator={false}
        >
          {!canSyncCloud ? (
            <View className="items-center gap-2 rounded-2xl border border-border bg-amber-500/10 p-4">
              <Lock size={20} color="#f59e0b" />
              <Text className="text-center text-sm text-foreground">
                Approved Account Needed for Cloud Links &amp; QR
              </Text>
              <Text className="text-center text-xs text-muted-foreground">
                You can still share this list as plain text below, or sign in with an approved
                account to create QR codes and share codes.
              </Text>
              <Button
                size="sm"
                onPress={() => {
                  onClose();
                  openAuthPrompt('generate cloud share links and QR codes');
                }}
                className="mt-1 rounded-xl px-4"
              >
                <Text>Sign In / Check Status</Text>
              </Button>
            </View>
          ) : !isOnline ? (
            <View className="items-center gap-2 rounded-2xl border border-border bg-secondary/50 p-4">
              <Text className="text-center text-sm text-foreground">Currently Offline</Text>
              <Text className="text-center text-xs text-muted-foreground">
                Reconnect to generate a cloud share code &amp; QR, or share as plain text below.
              </Text>
            </View>
          ) : isGenerating ? (
            <View className="items-center justify-center py-10">
              <ActivityIndicator size="large" color={colors.primary} />
              <Text className="mt-3 text-xs text-muted-foreground">
                Creating share snapshot &amp; QR...
              </Text>
            </View>
          ) : errorMessage ? (
            <View className="items-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-4">
              <Text className="text-center text-xs text-destructive">{errorMessage}</Text>
              <Button
                size="sm"
                variant="outline"
                onPress={() => void generateLink(note.id)}
                className="rounded-xl"
              >
                <Icon as={RefreshCw} className="size-3.5" />
                <Text>Try Again</Text>
              </Button>
            </View>
          ) : shareToken && shareLink ? (
            <View className="items-center gap-3">
              <NoteQrCode value={shareLink} size={184} />

              <View className="w-full rounded-xl border border-border bg-secondary/50 p-3">
                <Text className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Short Share Code (Remote)
                </Text>
                <View className="mt-1 flex-row items-center justify-between gap-2">
                  <Text className="font-mono text-base font-bold tracking-widest text-brand-text">
                    {shareToken}
                  </Text>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => void handleCopy(shareToken, 'code')}
                    className="h-8 rounded-lg px-3"
                  >
                    <Icon as={copiedTarget === 'code' ? Check : Copy} className="size-3.5" />
                    <Text>{copiedTarget === 'code' ? 'Copied' : 'Copy Code'}</Text>
                  </Button>
                </View>
              </View>

              <View className="w-full flex-row gap-2">
                <Button
                  variant="outline"
                  onPress={() => void handleCopy(shareLink, 'link')}
                  className="flex-1 rounded-xl"
                >
                  <Icon as={copiedTarget === 'link' ? Check : Copy} className="size-4" />
                  <Text>{copiedTarget === 'link' ? 'Link Copied' : 'Copy Link'}</Text>
                </Button>
                <Button onPress={() => void handleShareSnapshot()} className="flex-1 rounded-xl">
                  <Icon as={Share2} className="size-4" />
                  <Text>Share Link</Text>
                </Button>
              </View>
            </View>
          ) : null}

          <Separator />

          {/* Plain-Text Share (Works Offline & For All Accounts) */}
          <View className="gap-2">
            <Text className="text-xs text-muted-foreground">Or share as plain text</Text>
            <View className="flex-row gap-2">
              <Button
                variant="secondary"
                onPress={() => void handleCopy(formatNoteAsPlainText(note) || noteTitle, 'text')}
                className="flex-1 rounded-xl"
              >
                <Icon as={copiedTarget === 'text' ? Check : Copy} className="size-4" />
                <Text>{copiedTarget === 'text' ? 'Copied Text' : 'Copy Text'}</Text>
              </Button>
              <Button
                variant="outline"
                onPress={() => void handleSharePlainText()}
                className="flex-1 rounded-xl"
              >
                <Icon as={FileText} className="size-4" />
                <Text>Send Text</Text>
              </Button>
            </View>
          </View>
        </ScrollView>
      </DialogContent>
    </Dialog>
  );
}

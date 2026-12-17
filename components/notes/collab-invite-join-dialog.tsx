import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { CheckCircle2, Lock, Users } from 'lucide-react-native';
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
import { CollabInvitePreview } from '@/data/notes-types';
import { getAvatarColorForKey, getCollaboratorInitials } from '@/lib/notes-helpers';

type CollabInviteJoinDialogProps = {
  token: string | null;
  sourceLabel?: string;
  onClose: () => void;
  onJoined?: (noteId: string) => void;
};

export function CollabInviteJoinDialog({
  token,
  sourceLabel = 'Invite Link',
  onClose,
  onJoined,
}: CollabInviteJoinDialogProps) {
  const { isDark, colors, preferences } = useAppTheme();
  const { openAuthPrompt } = useAuth();
  const { canSyncCloud, previewCollabInvite, acceptCollabInvite } = useNotes();

  const [preview, setPreview] = useState<CollabInvitePreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setPreview(null);
      setErrorMessage(null);
      setIsLoading(false);
      setIsJoining(false);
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

    void previewCollabInvite(token)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'This collaboration invite is invalid, expired, or revoked.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, canSyncCloud, previewCollabInvite]);

  const handleJoin = async () => {
    if (!token || !preview || isJoining) return;
    if (preview.alreadyMember) {
      const targetId = preview.noteId;
      onClose();
      onJoined?.(targetId);
      return;
    }

    setIsJoining(true);
    setErrorMessage(null);
    try {
      const result = await acceptCollabInvite(token);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
      onJoined?.(result.noteId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not join this collaboration. Please try again.'
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } finally {
      setIsJoining(false);
    }
  };

  const surface = preview
    ? resolveNoteColorSurface(preview.color, {
        isDark,
        surfaceStyle: preferences.surfaceStyle,
        cardColor: colors.card,
        borderColor: colors.border,
      })
    : { bg: colors.card, border: colors.border };

  return (
    <Dialog
      open={Boolean(token)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isJoining) onClose();
      }}
    >
      <DialogContent className="w-[92vw] max-w-md rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle>Live Collaboration Invite</DialogTitle>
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
              Sign in with an approved Price Checker account to join live collaborative lists.
            </Text>
            <Button
              onPress={() => {
                onClose();
                openAuthPrompt('join live collaborative lists');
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
              Checking invite code {token}...
            </Text>
          </View>
        ) : errorMessage && !preview ? (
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
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1 flex-row items-center gap-2">
                <View
                  style={{ backgroundColor: getAvatarColorForKey(preview.ownerId) }}
                  className="h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full"
                >
                  {preview.ownerAvatarUrl ? (
                    <Image
                      source={{ uri: preview.ownerAvatarUrl }}
                      style={{ width: 32, height: 32 }}
                      contentFit="cover"
                    />
                  ) : (
                    <Text className="text-[11px] font-bold text-white">
                      {getCollaboratorInitials(preview.ownerName)}
                    </Text>
                  )}
                </View>
                <View className="flex-1">
                  <Text className="text-xs font-bold text-foreground" numberOfLines={1}>
                    {preview.ownerName}
                  </Text>
                  <Text className="text-[11px] text-muted-foreground">Owner • Live sync</Text>
                </View>
              </View>

              <View className="rounded-full bg-primary/15 px-2.5 py-1">
                <Text className="text-[11px] text-brand-text">
                  {preview.permission === 'editor' ? 'Can edit' : 'View only'}
                </Text>
              </View>
            </View>

            <View
              style={{ backgroundColor: surface.bg, borderColor: surface.border }}
              className="gap-1.5 rounded-2xl border p-3.5"
            >
              <Text className="text-sm font-bold text-foreground">
                {preview.title.trim() || 'Untitled list'}
              </Text>
              {preview.previewText ? (
                <Text className="text-xs leading-4 text-muted-foreground" numberOfLines={3}>
                  {preview.previewText}
                </Text>
              ) : null}
              {preview.mode === 'checklist' && preview.itemCount > 0 ? (
                <Text className="mt-1 text-[11px] text-muted-foreground">
                  {preview.itemCount} checklist item{preview.itemCount === 1 ? '' : 's'}
                </Text>
              ) : null}
            </View>

            {preview.alreadyMember ? (
              <View className="flex-row items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-2">
                <CheckCircle2 size={14} color={colors.brandText} />
                <Text className="text-xs text-brand-text">
                  {preview.isOwner
                    ? 'You are already the owner of this list.'
                    : 'You are already collaborating on this list.'}
                </Text>
              </View>
            ) : null}

            {errorMessage ? (
              <View className="rounded-xl bg-destructive/15 px-3 py-2">
                <Text className="text-xs text-destructive">{errorMessage}</Text>
              </View>
            ) : null}

            <DialogFooter className="flex-row gap-2">
              <Button
                variant="outline"
                disabled={isJoining}
                onPress={onClose}
                className="flex-1 rounded-xl"
              >
                <Text>Cancel</Text>
              </Button>
              <Button
                disabled={isJoining}
                onPress={() => void handleJoin()}
                className="flex-1 rounded-xl"
              >
                {isJoining ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <>
                    <Icon as={Users} className="size-4" />
                    <Text>{preview.alreadyMember ? 'Open List' : 'Join Live'}</Text>
                  </>
                )}
              </Button>
            </DialogFooter>
          </View>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

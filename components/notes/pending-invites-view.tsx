import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Check, Link2, Mail, QrCode, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';

import { resolveNoteColorSurface } from '@/constants/note-colors';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useAppTheme } from '@/context/theme-context';
import { PendingNoteInvite } from '@/data/notes-types';
import { getAvatarColorForKey, getCollaboratorInitials } from '@/lib/notes-helpers';

type PendingInvitesViewProps = {
  invites: PendingNoteInvite[];
  canSyncCloud: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onRespond: (noteId: string, accept: boolean) => Promise<void>;
  onOpenImportByCode: () => void;
  onOpenScannerQr: () => void;
  onOpenAuthPrompt: () => void;
};

export function PendingInvitesView({
  invites,
  canSyncCloud,
  isRefreshing,
  onRefresh,
  onRespond,
  onOpenImportByCode,
  onOpenScannerQr,
  onOpenAuthPrompt,
}: PendingInvitesViewProps) {
  const { isDark, colors, preferences } = useAppTheme();
  const { showAlert } = useAlertDialog();
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  const handleAction = async (invite: PendingNoteInvite, accept: boolean) => {
    if (busyInviteId) return;
    setBusyInviteId(invite.noteId);
    try {
      await onRespond(invite.noteId, accept);
      void Haptics.notificationAsync(
        accept
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Warning
      );
    } catch (error) {
      showAlert({
        title: accept ? 'Could Not Join List' : 'Could Not Decline Invite',
        description:
          error instanceof Error ? error.message : 'Please check your connection and try again.',
        destructive: true,
      });
    } finally {
      setBusyInviteId(null);
    }
  };

  return (
    <ScrollView
      className="flex-1"
      contentContainerClassName="px-4 pb-28 pt-3 gap-3"
      refreshControl={
        canSyncCloud ? (
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      {/* Quick Join Tools (Remote Code + In-Person QR) */}
      <View className="flex-row gap-2">
        <Button
          variant="secondary"
          onPress={() => {
            void Haptics.selectionAsync();
            onOpenImportByCode();
          }}
          className="flex-1 rounded-xl"
        >
          <Icon as={Link2} className="size-4" />
          <Text>Enter Link / Code</Text>
        </Button>
        <Button
          variant="outline"
          onPress={() => {
            void Haptics.selectionAsync();
            onOpenScannerQr();
          }}
          className="flex-1 rounded-xl"
        >
          <Icon as={QrCode} className="size-4" />
          <Text>Scan QR</Text>
        </Button>
      </View>

      {!canSyncCloud ? (
        <View className="mt-8 items-center rounded-2xl border border-border bg-card p-6">
          <View className="mb-3 h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15">
            <Mail size={22} color="#f59e0b" />
          </View>
          <Text className="text-center text-base text-foreground">
            Approved Account Required
          </Text>
          <Text className="mt-1.5 text-center text-xs leading-5 text-muted-foreground">
            Sign in with an approved Price Checker account to receive live collaboration invites.
          </Text>
          <Button onPress={onOpenAuthPrompt} className="mt-4 rounded-xl px-5">
            <Text>Sign In / Check Status</Text>
          </Button>
        </View>
      ) : invites.length === 0 ? (
        <View className="mt-12 items-center px-6">
          <View className="mb-3 h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <Mail size={26} color={colors.brandText} />
          </View>
          <Text className="text-center text-base text-foreground">No pending invites</Text>
          <Text className="mt-1.5 text-center text-xs leading-5 text-muted-foreground">
            When someone invites you by email to collaborate on a list or note, it will appear here
            for you to Accept or Decline.
          </Text>
        </View>
      ) : (
        invites.map((invite) => {
          const surface = resolveNoteColorSurface(invite.color, {
            isDark,
            surfaceStyle: preferences.surfaceStyle,
            cardColor: colors.card,
            borderColor: colors.border,
          });
          const isBusy = busyInviteId === invite.noteId;

          return (
            <View
              key={invite.noteId}
              style={{
                backgroundColor: surface.bg,
                borderColor: surface.border,
              }}
              className="gap-3 rounded-2xl border p-4"
            >
              {/* Inviter Header */}
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-1 flex-row items-center gap-2.5">
                  <View
                    style={{ backgroundColor: getAvatarColorForKey(invite.ownerId) }}
                    className="h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full"
                  >
                    {invite.ownerAvatarUrl ? (
                      <Image
                        source={{ uri: invite.ownerAvatarUrl }}
                        style={{ width: 36, height: 36 }}
                        contentFit="cover"
                      />
                    ) : (
                      <Text className="text-xs font-bold text-white">
                        {getCollaboratorInitials(invite.ownerName)}
                      </Text>
                    )}
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
                      {invite.ownerName}
                    </Text>
                    <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                      Invited you to collaborate
                    </Text>
                  </View>
                </View>

                <View className="rounded-full bg-background/70 px-2.5 py-1">
                  <Text className="text-[11px] text-brand-text">
                    {invite.permission === 'editor' ? 'Can edit' : 'View only'}
                  </Text>
                </View>
              </View>

              {/* Note Preview */}
              <View className="rounded-xl bg-background/55 p-3">
                <Text className="text-sm font-bold text-foreground" numberOfLines={2}>
                  {invite.title.trim() || 'Untitled list'}
                </Text>
                {invite.previewText ? (
                  <Text className="mt-1 text-xs leading-4 text-muted-foreground" numberOfLines={3}>
                    {invite.previewText}
                  </Text>
                ) : null}
                {invite.mode === 'checklist' && invite.itemCount > 0 ? (
                  <Text className="mt-1.5 text-[11px] text-muted-foreground">
                    {invite.itemCount} checklist item{invite.itemCount === 1 ? '' : 's'}
                  </Text>
                ) : null}
              </View>

              {/* Accept / Decline Buttons */}
              <View className="flex-row gap-2">
                <Button
                  variant="outline"
                  disabled={isBusy}
                  onPress={() => void handleAction(invite, false)}
                  className="flex-1 rounded-xl bg-background/70"
                >
                  <Icon as={X} className="size-4" />
                  <Text>Decline</Text>
                </Button>
                <Button
                  disabled={isBusy}
                  onPress={() => void handleAction(invite, true)}
                  className="flex-1 rounded-xl"
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.primaryForeground} />
                  ) : (
                    <>
                      <Icon as={Check} className="size-4" />
                      <Text>Accept &amp; Join</Text>
                    </>
                  )}
                </Button>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

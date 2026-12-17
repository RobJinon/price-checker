import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  LogOut,
  Pencil,
  QrCode,
  Send,
  Share2,
  X,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';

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
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import {
  CollaboratorPermission,
  NoteCollaborator,
  NoteItem,
} from '@/data/notes-types';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';
import {
  buildCollabInviteDeepLink,
  getAvatarColorForKey,
  getCollaboratorInitials,
  isNoteOwner,
} from '@/lib/notes-helpers';

type CollaboratorsDialogProps = {
  note: NoteItem | null;
  open: boolean;
  onClose: () => void;
  onLeftNote?: (noteId: string) => void;
};

type GeneratedCollabInvite = {
  token: string;
  link: string;
  permission: CollaboratorPermission;
};

export function CollaboratorsDialog({
  note,
  open,
  onClose,
  onLeftNote,
}: CollaboratorsDialogProps) {
  const { colors } = useAppTheme();
  const { showConfirm, showAlert } = useAlertDialog();
  const {
    inviteCollaboratorByEmail,
    updateCollaboratorPermission,
    removeCollaborator,
    leaveSharedNote,
    createCollabInviteLink,
  } = useNotes();
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();

  const [emailInput, setEmailInput] = useState('');
  const [invitePermission, setInvitePermission] = useState<CollaboratorPermission>('editor');
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  // Sub-view for Collab Invite Link / Short Code (INV-XXXXXX) & QR
  const [showInviteLinkView, setShowInviteLinkView] = useState(false);
  const [qrPermission, setQrPermission] = useState<CollaboratorPermission>('editor');
  const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState<GeneratedCollabInvite | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    resetKeyboardOffset();
    if (open) {
      setEmailInput('');
      setInvitePermission('editor');
      setFeedback(null);
      setShowInviteLinkView(false);
      setGeneratedInvite(null);
      setCopiedTarget(null);
    }
  }, [open, note?.id, resetKeyboardOffset]);

  if (!note) return null;

  const owner = isNoteOwner(note);
  const noteTitle = note.title.trim() || 'Untitled list';

  const handleInviteByEmail = async () => {
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setFeedback({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }

    setIsSendingInvite(true);
    setFeedback(null);
    try {
      const invited = await inviteCollaboratorByEmail(note.id, trimmed, invitePermission);
      setEmailInput('');
      setFeedback({
        kind: 'success',
        text: `Invite sent to ${invited.displayName} (${
          invited.permission === 'editor' ? 'Can edit' : 'View only'
        }) + push notification dispatched.`,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setFeedback({
        kind: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'No approved Price Checker user found for that email.',
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } finally {
      setIsSendingInvite(false);
    }
  };

  const handleToggleRole = async (collab: NoteCollaborator) => {
    if (!owner || updatingUserId) return;
    const nextPermission: CollaboratorPermission =
      collab.permission === 'editor' ? 'viewer' : 'editor';
    setUpdatingUserId(collab.userId);
    try {
      await updateCollaboratorPermission(note.id, collab.userId, nextPermission);
      void Haptics.selectionAsync();
    } catch (error) {
      showAlert({
        title: 'Could Not Update Role',
        description: error instanceof Error ? error.message : 'Please try again.',
        destructive: true,
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleRemoveCollaborator = (collab: NoteCollaborator) => {
    const isPending = collab.inviteStatus === 'pending';
    showConfirm({
      title: isPending ? 'Cancel invite?' : `Remove ${collab.displayName}?`,
      description: isPending
        ? `Cancel the pending invitation for ${collab.email}?`
        : `${collab.displayName} will immediately lose access to "${noteTitle}".`,
      confirmLabel: isPending ? 'Cancel Invite' : 'Remove',
      destructive: true,
      onConfirm: async () => {
        try {
          await removeCollaborator(note.id, collab.userId);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (error) {
          showAlert({
            title: 'Action Failed',
            description: error instanceof Error ? error.message : 'Please try again.',
            destructive: true,
          });
        }
      },
    });
  };

  const handleLeave = () => {
    showConfirm({
      title: 'Leave shared note?',
      description: `You will lose access to "${noteTitle}" owned by ${note.ownerName} unless they invite you again.`,
      confirmLabel: 'Leave',
      destructive: true,
      onConfirm: async () => {
        try {
          await leaveSharedNote(note.id);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onClose();
          onLeftNote?.(note.id);
        } catch (error) {
          showAlert({
            title: 'Could Not Leave Note',
            description: error instanceof Error ? error.message : 'Please try again.',
            destructive: true,
          });
        }
      },
    });
  };

  const handleGenerateCollabInvite = async (permission: CollaboratorPermission) => {
    setQrPermission(permission);
    setShowInviteLinkView(true);
    setIsGeneratingInvite(true);
    setCopiedTarget(null);
    try {
      const created = await createCollabInviteLink(note.id, permission);
      const scheme = resolveActiveAppScheme();
      setGeneratedInvite({
        token: created.token,
        link: buildCollabInviteDeepLink(created.token, scheme),
        permission: created.permission,
      });
    } catch (error) {
      setShowInviteLinkView(false);
      showAlert({
        title: 'Could Not Generate Invite',
        description: error instanceof Error ? error.message : 'Please try again when online.',
        destructive: true,
      });
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  const handleCopyText = async (value: string, target: 'code' | 'link') => {
    await Clipboard.setStringAsync(value);
    setCopiedTarget(target);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => {
      setCopiedTarget((prev) => (prev === target ? null : prev));
    }, 1800);
  };

  const handleShareNative = async () => {
    if (!generatedInvite) return;
    const roleLabel = generatedInvite.permission === 'editor' ? 'edit' : 'view';
    try {
      await Share.share({
        message: `Join my "${noteTitle}" list (${roleLabel}) in Price Checker!\n\nCode: ${generatedInvite.token}\nLink: ${generatedInvite.link}`,
      });
    } catch {
      // User dismissed OS share sheet
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-h-full w-[92vw] max-w-md border-0 bg-transparent p-0 shadow-none">
        <Animated.View
          style={animatedDialogStyle}
          className="rounded-2xl border border-border bg-card p-5 shadow-xl"
        >
          {showInviteLinkView ? (
            <View className="gap-3">
              <View className="flex-row items-center gap-2 pr-6">
                <Pressable
                  onPress={() => setShowInviteLinkView(false)}
                  hitSlop={8}
                  className="h-8 w-8 items-center justify-center rounded-xl bg-secondary active:opacity-75"
                >
                  <ArrowLeft size={16} color={colors.foreground} />
                </Pressable>
                <View className="flex-1">
                  <DialogTitle>Collab Invite Link &amp; QR</DialogTitle>
                  <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                    {noteTitle}
                  </Text>
                </View>
              </View>

              {/* Permission Selector for Invite Link/QR */}
              <View className="flex-row gap-2">
                <PermissionPill
                  label="Can edit"
                  icon={Pencil}
                  selected={qrPermission === 'editor'}
                  disabled={isGeneratingInvite}
                  onPress={() => void handleGenerateCollabInvite('editor')}
                />
                <PermissionPill
                  label="View only"
                  icon={Eye}
                  selected={qrPermission === 'viewer'}
                  disabled={isGeneratingInvite}
                  onPress={() => void handleGenerateCollabInvite('viewer')}
                />
              </View>

              {isGeneratingInvite || !generatedInvite ? (
                <View className="items-center justify-center py-12">
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text className="mt-3 text-xs text-muted-foreground">
                    Generating invite code &amp; QR...
                  </Text>
                </View>
              ) : (
                <ScrollView
                  className="max-h-[420px]"
                  contentContainerClassName="items-center gap-3 pb-1"
                  showsVerticalScrollIndicator={false}
                >
                  <Text className="text-center text-xs leading-4 text-muted-foreground">
                    Scan in person with the main Scanner tab, or send the short code / link to an
                    approved user remotely.
                  </Text>

                  <NoteQrCode value={generatedInvite.link} size={180} />

                  {/* Short Code Box */}
                  <View className="w-full rounded-xl border border-border bg-secondary/50 p-3">
                    <Text className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Short Invite Code (Remote)
                    </Text>
                    <View className="mt-1 flex-row items-center justify-between gap-2">
                      <Text className="font-mono text-base font-bold tracking-widest text-brand-text">
                        {generatedInvite.token}
                      </Text>
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => void handleCopyText(generatedInvite.token, 'code')}
                        className="h-8 rounded-lg px-3"
                      >
                        <Icon as={copiedTarget === 'code' ? Check : Copy} className="size-3.5" />
                        <Text>{copiedTarget === 'code' ? 'Copied' : 'Copy Code'}</Text>
                      </Button>
                    </View>
                  </View>

                  {/* Deep Link Actions */}
                  <View className="w-full flex-row gap-2">
                    <Button
                      variant="outline"
                      onPress={() => void handleCopyText(generatedInvite.link, 'link')}
                      className="flex-1 rounded-xl"
                    >
                      <Icon as={copiedTarget === 'link' ? Check : Copy} className="size-4" />
                      <Text>{copiedTarget === 'link' ? 'Link Copied' : 'Copy Link'}</Text>
                    </Button>
                    <Button onPress={() => void handleShareNative()} className="flex-1 rounded-xl">
                      <Icon as={Share2} className="size-4" />
                      <Text>Share</Text>
                    </Button>
                  </View>
                </ScrollView>
              )}
            </View>
          ) : (
            <View className="gap-3">
              <DialogHeader>
                <DialogTitle>Collaborators</DialogTitle>
                <DialogDescription>
                  Live multi-user editing for approved Price Checker accounts.
                </DialogDescription>
              </DialogHeader>

              {/* Current Owner + Collaborators List */}
              <ScrollView
                className="max-h-56"
                contentContainerClassName="gap-2"
                keyboardShouldPersistTaps="handled"
              >
                {/* Owner Row */}
                <View className="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-secondary/35 p-2.5">
                  <View className="flex-1 flex-row items-center gap-2.5">
                    <MemberAvatar
                      seed={note.ownerId ?? note.ownerName}
                      name={note.ownerName}
                      avatarUrl={note.ownerAvatarUrl}
                    />
                    <View className="flex-1">
                      <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
                        {owner ? `${note.ownerName} (You)` : note.ownerName}
                      </Text>
                      {note.ownerEmail ? (
                        <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                          {note.ownerEmail}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View className="rounded-full bg-primary/15 px-2.5 py-1">
                    <Text className="text-[11px] text-brand-text">Owner</Text>
                  </View>
                </View>

                {/* Collaborator Rows */}
                {note.collaborators.map((collab) => {
                  const isBusy = updatingUserId === collab.userId;
                  return (
                    <View
                      key={collab.userId}
                      className="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-card p-2.5"
                    >
                      <View className="flex-1 flex-row items-center gap-2.5">
                        <MemberAvatar
                          seed={collab.userId}
                          name={collab.displayName || collab.email}
                          avatarUrl={collab.avatarUrl}
                        />
                        <View className="flex-1">
                          <View className="flex-row items-center gap-1.5">
                            <Text className="text-sm text-foreground" numberOfLines={1}>
                              {collab.displayName || collab.email}
                            </Text>
                            {collab.inviteStatus === 'pending' ? (
                              <View className="rounded-full bg-amber-500/20 px-1.5 py-0.5">
                                <Text className="text-[10px] text-amber-600 dark:text-amber-400">
                                  Pending
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                            {collab.email}
                          </Text>
                        </View>
                      </View>

                      <View className="flex-row items-center gap-1.5">
                        {owner ? (
                          <>
                            <Pressable
                              disabled={isBusy}
                              onPress={() => void handleToggleRole(collab)}
                              className="rounded-lg border border-border bg-secondary px-2 py-1 active:opacity-75"
                            >
                              {isBusy ? (
                                <ActivityIndicator size="small" color={colors.brandText} />
                              ) : (
                                <Text className="text-[11px] text-foreground">
                                  {collab.permission === 'editor' ? 'Can edit' : 'View only'}
                                </Text>
                              )}
                            </Pressable>
                            <Pressable
                              onPress={() => handleRemoveCollaborator(collab)}
                              hitSlop={6}
                              accessibilityLabel={`Remove ${collab.displayName}`}
                              className="h-7 w-7 items-center justify-center rounded-lg bg-destructive/15 active:opacity-75"
                            >
                              <X size={14} color="#ef4444" />
                            </Pressable>
                          </>
                        ) : (
                          <View className="rounded-lg bg-secondary px-2 py-1">
                            <Text className="text-[11px] text-muted-foreground">
                              {collab.permission === 'editor' ? 'Can edit' : 'View only'}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              {owner ? (
                <>
                  <Separator />

                  {/* Privacy-Safe Exact Email Invite Form */}
                  <View className="gap-2">
                    <Text className="text-xs text-muted-foreground">
                      Invite by exact approved email
                    </Text>

                    <Input
                      value={emailInput}
                      onChangeText={(value) => {
                        setEmailInput(value);
                        if (feedback) setFeedback(null);
                      }}
                      placeholder="name@example.com"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="send"
                      onSubmitEditing={() => void handleInviteByEmail()}
                      className="h-10 rounded-xl bg-secondary/40 text-sm"
                    />

                    <View className="flex-row items-center gap-2">
                      <PermissionPill
                        label="Can edit"
                        icon={Pencil}
                        selected={invitePermission === 'editor'}
                        onPress={() => setInvitePermission('editor')}
                      />
                      <PermissionPill
                        label="View only"
                        icon={Eye}
                        selected={invitePermission === 'viewer'}
                        onPress={() => setInvitePermission('viewer')}
                      />
                    </View>

                    {feedback ? (
                      <View
                        className={`rounded-xl px-3 py-2 ${
                          feedback.kind === 'success' ? 'bg-primary/15' : 'bg-destructive/15'
                        }`}
                      >
                        <Text
                          className={`text-xs ${
                            feedback.kind === 'success' ? 'text-brand-text' : 'text-destructive'
                          }`}
                        >
                          {feedback.text}
                        </Text>
                      </View>
                    ) : null}

                    <Button
                      disabled={isSendingInvite}
                      onPress={() => void handleInviteByEmail()}
                      className="mt-0.5 rounded-xl"
                    >
                      {isSendingInvite ? (
                        <ActivityIndicator size="small" color={colors.primaryForeground} />
                      ) : (
                        <>
                          <Icon as={Send} className="size-4" />
                          <Text>Send Invite</Text>
                        </>
                      )}
                    </Button>
                  </View>

                  <Separator />

                  {/* Collab Invite Link / Short Code & QR Trigger */}
                  <Button
                    variant="outline"
                    onPress={() => void handleGenerateCollabInvite('editor')}
                    className="rounded-xl"
                  >
                    <Icon as={QrCode} className="size-4" />
                    <Text>Invite via Link, Code or QR</Text>
                  </Button>
                </>
              ) : (
                <View className="gap-2 pt-1">
                  <Text className="text-xs text-muted-foreground">
                    Only the owner ({note.ownerName}) can invite or remove collaborators.
                  </Text>
                  <Button
                    variant="destructive"
                    onPress={handleLeave}
                    className="rounded-xl"
                  >
                    <Icon as={LogOut} className="size-4" />
                    <Text>Leave Shared Note</Text>
                  </Button>
                </View>
              )}
            </View>
          )}
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

function MemberAvatar({
  seed,
  name,
  avatarUrl,
}: {
  seed: string;
  name: string;
  avatarUrl: string | null;
}) {
  return (
    <View
      style={{ backgroundColor: getAvatarColorForKey(seed) }}
      className="h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full"
    >
      {avatarUrl ? (
        <Image source={{ uri: avatarUrl }} style={{ width: 32, height: 32 }} contentFit="cover" />
      ) : (
        <Text className="text-[11px] font-bold text-white">
          {getCollaboratorInitials(name)}
        </Text>
      )}
    </View>
  );
}

function PermissionPill({
  label,
  icon: IconComponent,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  icon: typeof Pencil;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border py-2 active:opacity-80 ${
        selected ? 'border-primary bg-primary/15' : 'border-border bg-secondary/40'
      }`}
    >
      <IconComponent
        size={14}
        color={selected ? colors.brandText : colors.mutedForeground}
      />
      <Text className={`text-xs ${selected ? 'text-brand-text' : 'text-muted-foreground'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

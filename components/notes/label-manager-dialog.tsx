import * as Haptics from 'expo-haptics';
import { Check, Plus, Tag, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { NotesToastTone } from '@/components/notes/notes-toast';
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
import { Text } from '@/components/ui/text';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import { NoteLabel } from '@/data/notes-types';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';

type LabelManagerDialogProps = {
  open: boolean;
  autoFocusCreate?: boolean;
  onClose: () => void;
  onLabelDeleted?: (labelId: string) => void;
  onNotify?: (message: string, options?: { tone?: NotesToastTone }) => void;
};

export function LabelManagerDialog({
  open,
  autoFocusCreate,
  onClose,
  onLabelDeleted,
  onNotify,
}: LabelManagerDialogProps) {
  const { labels, createLabel, renameLabel, deleteLabel } = useNotes();
  const { showConfirm } = useAlertDialog();
  const { colors } = useAppTheme();
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();

  const createInputRef = useRef<TextInput>(null);
  const [newLabelName, setNewLabelName] = useState('');
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    resetKeyboardOffset();
    if (open) {
      setNewLabelName('');
      setErrorMessage(null);
      const nextDrafts: Record<string, string> = {};
      for (const label of labels) {
        nextDrafts[label.id] = label.name;
      }
      setDraftNames(nextDrafts);

      if (autoFocusCreate) {
        setTimeout(() => createInputRef.current?.focus(), 180);
      }
    }
  }, [open, autoFocusCreate, labels, resetKeyboardOffset]);

  const handleCreate = () => {
    const trimmed = newLabelName.trim();
    if (!trimmed) {
      setErrorMessage('Enter a label name first.');
      return;
    }
    const duplicate = labels.some(
      (l) => l.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setErrorMessage(`A label named "${trimmed}" already exists.`);
      return;
    }

    const created = createLabel(trimmed);
    if (created) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNewLabelName('');
      setErrorMessage(null);
      onNotify?.(`Created label "${created.name}"`, { tone: 'success' });
    }
  };

  const handleRename = (label: NoteLabel) => {
    const candidate = (draftNames[label.id] ?? label.name).trim();
    if (!candidate) {
      setDraftNames((prev) => ({ ...prev, [label.id]: label.name }));
      setErrorMessage('Label name cannot be empty.');
      return;
    }
    if (candidate === label.name) return;

    const ok = renameLabel(label.id, candidate);
    if (!ok) {
      setErrorMessage(`A label named "${candidate}" already exists.`);
      setDraftNames((prev) => ({ ...prev, [label.id]: label.name }));
      return;
    }

    void Haptics.selectionAsync();
    setErrorMessage(null);
    onNotify?.(`Renamed label to "${candidate}"`, { tone: 'success' });
  };

  const handleRequestDelete = (label: NoteLabel) => {
    showConfirm({
      title: `Delete "${label.name}"?`,
      description:
        'This label will be removed from all lists and notes, but your notes themselves will not be deleted.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        deleteLabel(label.id);
        onLabelDeleted?.(label.id);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onNotify?.(`Deleted label "${label.name}"`, { tone: 'destructive' });
      },
    });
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
          <DialogHeader className="mb-3">
            <DialogTitle>Edit Labels</DialogTitle>
            <DialogDescription>
              Create categories like Grocery, Recipes, or Parts List. Deleting a label keeps your
              notes intact.
            </DialogDescription>
          </DialogHeader>

          {/* Create New Label Row */}
          <View className="flex-row items-center gap-2">
            <Input
              ref={createInputRef}
              value={newLabelName}
              onChangeText={(value) => {
                setNewLabelName(value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Create new label..."
              maxLength={60}
              returnKeyType="done"
              onSubmitEditing={handleCreate}
              className="h-10 flex-1 rounded-xl bg-secondary/50 text-sm"
            />
            <Button size="sm" onPress={handleCreate} className="h-10 rounded-xl px-3.5">
              <Icon as={Plus} className="size-4" />
              <Text>Add</Text>
            </Button>
          </View>

          {errorMessage ? (
            <Text className="mt-2 text-xs text-destructive">{errorMessage}</Text>
          ) : null}

          {/* Existing Labels List */}
          <ScrollView
            className="mt-3 max-h-64"
            contentContainerClassName="gap-2 pb-1"
            keyboardShouldPersistTaps="handled"
          >
            {labels.length === 0 ? (
              <View className="items-center py-6">
                <Tag size={22} color={colors.mutedForeground} />
                <Text className="mt-2 text-center text-xs text-muted-foreground">
                  No custom labels yet. Add your first one above.
                </Text>
              </View>
            ) : (
              labels.map((label) => {
                const draft = draftNames[label.id] ?? label.name;
                const isDirty = draft.trim() !== label.name && draft.trim().length > 0;
                return (
                  <View key={label.id} className="flex-row items-center gap-2">
                    <View className="h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary/60">
                      <Tag size={15} color={colors.mutedForeground} />
                    </View>
                    <Input
                      value={draft}
                      onChangeText={(value) => {
                        setDraftNames((prev) => ({ ...prev, [label.id]: value }));
                        if (errorMessage) setErrorMessage(null);
                      }}
                      onEndEditing={() => handleRename(label)}
                      onSubmitEditing={() => handleRename(label)}
                      maxLength={60}
                      returnKeyType="done"
                      className="h-9 flex-1 rounded-xl bg-secondary/40 text-sm"
                    />
                    {isDirty ? (
                      <Pressable
                        onPress={() => handleRename(label)}
                        hitSlop={6}
                        accessibilityLabel={`Save ${label.name}`}
                        className="h-9 w-9 items-center justify-center rounded-xl bg-primary active:opacity-80"
                      >
                        <Check size={16} color={colors.primaryForeground} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => handleRequestDelete(label)}
                      hitSlop={6}
                      accessibilityLabel={`Delete ${label.name}`}
                      className="h-9 w-9 items-center justify-center rounded-xl bg-destructive/15 active:opacity-75"
                    >
                      <Trash2 size={15} color="#ef4444" />
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>

          <View className="mt-4 flex-row justify-end">
            <Button
              variant="secondary"
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              className="rounded-xl px-5"
            >
              <Text>Done</Text>
            </Button>
          </View>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

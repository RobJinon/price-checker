import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { ArrowRight, ClipboardPaste } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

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
import { ParsedNotesLink } from '@/data/notes-types';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';
import { parseListsNotesLinkOrCode } from '@/lib/notes-helpers';

type ImportByCodeDialogProps = {
  open: boolean;
  onClose: () => void;
  onResolved: (parsed: NonNullable<ParsedNotesLink>) => void;
};

export function ImportByCodeDialog({
  open,
  onClose,
  onResolved,
}: ImportByCodeDialogProps) {
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();
  const [rawInput, setRawInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    resetKeyboardOffset();
    if (open) {
      setRawInput('');
      setErrorMessage(null);
    }
  }, [open, resetKeyboardOffset]);

  const handlePaste = async () => {
    try {
      const text = (await Clipboard.getStringAsync()).trim();
      if (!text) {
        setErrorMessage('Your clipboard is empty.');
        return;
      }
      // If user copied a full chat message containing a link or code, extract it automatically!
      const tokenMatch =
        text.match(/price-checker(?:-(?:dev|alpha))?:\/\/notes\/(?:share|collab)\/[A-Za-z0-9_-]+/i) ??
        text.match(/\b(?:SHR|INV)-[A-Z0-9]{6,24}\b/i);
      const extracted = tokenMatch ? tokenMatch[0] : text;
      setRawInput(extracted);
      setErrorMessage(null);
      void Haptics.selectionAsync();
    } catch {
      setErrorMessage('Could not read clipboard. Please paste directly into the field.');
    }
  };

  const handleSubmit = () => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setErrorMessage('Paste a share link or short code (SHR-... or INV-...).');
      return;
    }

    // Also allow extracting a link/code if the user pasted a whole chat message
    const candidate =
      trimmed.match(/price-checker(?:-(?:dev|alpha))?:\/\/notes\/(?:share|collab)\/[A-Za-z0-9_-]+/i)?.[0] ??
      trimmed.match(/\b(?:SHR|INV)-[A-Z0-9]{6,24}\b/i)?.[0] ??
      trimmed;

    const parsed = parseListsNotesLinkOrCode(candidate);
    if (!parsed) {
      setErrorMessage(
        'Unrecognized link or code. Enter a Share Copy code (SHR-XXXXXX), Collab Invite code (INV-XXXXXX), or full Price Checker link.'
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    void Haptics.selectionAsync();
    onClose();
    onResolved(parsed);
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
          className="gap-3.5 rounded-2xl border border-border bg-card p-5 shadow-xl"
        >
          <DialogHeader>
            <DialogTitle>Import / Join by Link or Code</DialogTitle>
            <DialogDescription>
              Can&apos;t scan a QR in person? Paste a Share Copy code (SHR-...), Collab Invite code
              (INV-...), or full link sent over chat.
            </DialogDescription>
          </DialogHeader>

          <View className="flex-row items-center gap-2">
            <Input
              value={rawInput}
              onChangeText={(value) => {
                setRawInput(value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="SHR-XXXXXX, INV-XXXXXX, or link"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={handleSubmit}
              className="h-10 flex-1 rounded-xl bg-secondary/40 font-mono text-xs"
            />
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void handlePaste()}
              className="h-10 rounded-xl px-3"
            >
              <Icon as={ClipboardPaste} className="size-4" />
              <Text>Paste</Text>
            </Button>
          </View>

          {errorMessage ? (
            <View className="rounded-xl bg-destructive/15 px-3 py-2">
              <Text className="text-xs text-destructive">{errorMessage}</Text>
            </View>
          ) : null}

          <View className="flex-row gap-2 pt-1">
            <Button variant="outline" onPress={onClose} className="flex-1 rounded-xl">
              <Text>Cancel</Text>
            </Button>
            <Button onPress={handleSubmit} className="flex-1 rounded-xl">
              <Text>Lookup</Text>
              <Icon as={ArrowRight} className="size-4" />
            </Button>
          </View>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}

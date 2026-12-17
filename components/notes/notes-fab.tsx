import * as Haptics from 'expo-haptics';
import { CheckSquare, FileText, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { NoteMode } from '@/data/notes-types';

type NotesFabProps = {
  visible: boolean;
  onCreateNote: (mode: NoteMode) => void;
};

export function NotesFab({ visible, onCreateNote }: NotesFabProps) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);

  if (!visible) return null;

  const handleSelectMode = (mode: NoteMode) => {
    setIsOpen(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onCreateNote(mode);
  };

  return (
    <>
      {isOpen ? (
        <Pressable
          onPress={() => setIsOpen(false)}
          accessibilityLabel="Close create menu"
          className="absolute inset-0 z-20 bg-black/25"
        />
      ) : null}

      <View
        pointerEvents="box-none"
        className="absolute bottom-5 right-4 z-30 items-end gap-2.5"
      >
        {isOpen ? (
          <Animated.View
            entering={FadeInDown.duration(160)}
            exiting={FadeOutDown.duration(120)}
            className="items-end gap-2"
          >
            <Pressable
              onPress={() => handleSelectMode('checklist')}
              className="flex-row items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 shadow-lg active:opacity-85"
            >
              <CheckSquare size={16} color={colors.brandText} />
              <Text className="text-sm text-foreground">New Checklist</Text>
            </Pressable>

            <Pressable
              onPress={() => handleSelectMode('text')}
              className="flex-row items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 shadow-lg active:opacity-85"
            >
              <FileText size={16} color={colors.brandText} />
              <Text className="text-sm text-foreground">New Text Note</Text>
            </Pressable>
          </Animated.View>
        ) : null}

        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            setIsOpen((prev) => !prev);
          }}
          accessibilityRole="button"
          accessibilityLabel={isOpen ? 'Close quick add menu' : 'Add new list or note'}
          style={{ backgroundColor: colors.primary }}
          className="h-14 w-14 items-center justify-center rounded-2xl shadow-xl active:opacity-85"
        >
          {isOpen ? (
            <X size={24} color={colors.primaryForeground} />
          ) : (
            <Plus size={26} color={colors.primaryForeground} />
          )}
        </Pressable>
      </View>
    </>
  );
}

import * as Haptics from 'expo-haptics';
import { Check } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import {
  NOTE_COLOR_PRESETS,
  resolveNoteColorSurface,
} from '@/constants/note-colors';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { NoteColorId } from '@/data/notes-types';

type NoteColorPickerProps = {
  selectedColor: NoteColorId;
  onSelectColor: (color: NoteColorId) => void;
};

export function NoteColorPicker({
  selectedColor,
  onSelectColor,
}: NoteColorPickerProps) {
  const { isDark, colors, preferences } = useAppTheme();

  return (
    <View className="border-t border-border/70 bg-card px-4 py-3">
      <Text className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        Note Color
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="flex-row items-center gap-2.5 pr-2"
      >
        {NOTE_COLOR_PRESETS.map((preset) => {
          const surface = resolveNoteColorSurface(preset.id, {
            isDark,
            surfaceStyle: preferences.surfaceStyle,
            cardColor: colors.card,
            borderColor: colors.border,
          });
          const isSelected = selectedColor === preset.id;

          return (
            <Pressable
              key={preset.id}
              onPress={() => {
                void Haptics.selectionAsync();
                onSelectColor(preset.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${preset.name} color`}
              accessibilityState={{ selected: isSelected }}
              className="items-center gap-1 active:opacity-75"
            >
              <View
                style={{
                  backgroundColor: surface.bg,
                  borderColor: isSelected ? colors.primary : surface.border,
                }}
                className="h-9 w-9 items-center justify-center rounded-full border-2"
              >
                {isSelected ? <Check size={16} color={colors.foreground} strokeWidth={2.8} /> : null}
              </View>
              <Text
                className={`text-[10px] ${
                  isSelected ? 'text-brand-text' : 'text-muted-foreground'
                }`}
              >
                {preset.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

import { ArrowLeft, type LucideIcon } from 'lucide-react-native';
import { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';

export type ScreenHeaderProps = {
  /** Small uppercase theme-colored eyebrow label (e.g. "Catalog • 42 items"). */
  eyebrow: string;
  /** Main screen title. */
  title: string;
  /** Lucide icon shown in the soft themed rounded-xl badge (or inline in eyebrow when onBack is used). */
  icon?: LucideIcon;
  /** Optional back handler for nested stack screens (e.g. Settings sub-pages). */
  onBack?: () => void;
  /** Accessibility label for the back button. */
  backAccessibilityLabel?: string;
  /** Optional right-side action slot (CTA buttons, avatar, etc.). */
  right?: ReactNode;
};

export function ScreenHeader({
  eyebrow,
  title,
  icon: IconComponent,
  onBack,
  backAccessibilityLabel = 'Go back',
  right,
}: ScreenHeaderProps) {
  const { colors } = useAppTheme();

  return (
    <View className="flex-row items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
      <View className="flex-1 flex-row items-center gap-2.5 pr-1">
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={8}
            accessibilityLabel={backAccessibilityLabel}
            className="h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary active:opacity-75"
          >
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </Pressable>
        ) : IconComponent ? (
          <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
            <IconComponent size={19} color={colors.brandText} />
          </View>
        ) : null}

        <View className="flex-1">
          <View className="flex-row items-center gap-1">
            {onBack && IconComponent ? (
              <IconComponent size={11} color={colors.brandText} />
            ) : null}
            <Text
              className="flex-1 text-[10px] font-bold uppercase tracking-widest text-brand-text"
              numberOfLines={1}
            >
              {eyebrow}
            </Text>
          </View>
          <Text
            className="mt-0.5 text-lg font-extrabold tracking-tight text-foreground"
            numberOfLines={1}
          >
            {title}
          </Text>
        </View>
      </View>

      {right ? (
        <View className="shrink-0 flex-row items-center gap-1.5">{right}</View>
      ) : null}
    </View>
  );
}

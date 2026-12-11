import * as Haptics from 'expo-haptics';
import { CheckCircle2 } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { ROLE_OPTIONS, UserRole } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';

export type RoleOption = {
  value: UserRole;
  label: string;
  description: string;
};

export type RoleSelectorProps = {
  selectedRole: UserRole;
  onSelectRole: (role: UserRole) => void;
  options?: RoleOption[];
  isRoleAllowed?: (role: UserRole) => boolean;
  disabled?: boolean;
};

export function RoleSelector({
  selectedRole,
  onSelectRole,
  options = ROLE_OPTIONS,
  isRoleAllowed,
  disabled = false,
}: RoleSelectorProps) {
  const { colors } = useAppTheme();
  return (
    <View className="gap-2">
      {options.map((option) => {
        const allowed = isRoleAllowed ? isRoleAllowed(option.value) : true;
        const selected = selectedRole === option.value;
        return (
          <Pressable
            key={option.value}
            disabled={!allowed || disabled}
            onPress={() => {
              Haptics.selectionAsync();
              onSelectRole(option.value);
            }}
            className={`rounded-xl border px-3.5 py-2.5 ${
              selected
                ? 'border-primary bg-primary/10'
                : 'border-border bg-card'
            } ${!allowed ? 'opacity-40' : 'active:opacity-80'}`}
          >
            <View className="flex-row items-center justify-between">
              <Text
                className={`text-sm font-semibold ${
                  selected ? 'text-brand-text' : 'text-foreground'
                }`}
              >
                {option.label}
              </Text>
              {selected && <CheckCircle2 size={16} color={colors.brandText} />}
            </View>
            <Text className="mt-0.5 text-xs text-muted-foreground">
              {option.description}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

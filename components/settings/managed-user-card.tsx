import { ChevronRight, UserCheck } from 'lucide-react-native';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ManagedUser } from '@/components/settings/user-management-types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { formatRoleLabel } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import {
  getRoleBadgeStyle,
  getUserInitials,
  getUserStatusBadgeStyle,
} from '@/lib/user-helpers';

export type ManagedUserCardProps = {
  item: ManagedUser;
  isSelf: boolean;
  isApproving: boolean;
  onPress: (user: ManagedUser) => void;
  onQuickApprove: (user: ManagedUser) => void;
};

export function ManagedUserCard({
  item,
  isSelf,
  isApproving,
  onPress,
  onQuickApprove,
}: ManagedUserCardProps) {
  const { colors } = useAppTheme();
  const roleBadge = getRoleBadgeStyle(item.role);
  const statusBadge = getUserStatusBadgeStyle(item.status);

  return (
    <Pressable
      onPress={() => onPress(item)}
      className="flex-row items-center gap-3 rounded-xl border border-border bg-card p-4 active:opacity-85"
    >
      <Avatar
        alt={item.full_name || item.email}
        className="size-11 border border-border"
      >
        {item.avatar_url ? (
          <AvatarImage source={{ uri: item.avatar_url }} />
        ) : null}
        <AvatarFallback>
          <Text className="text-xs font-bold text-foreground">
            {getUserInitials(item.full_name, item.email)}
          </Text>
        </AvatarFallback>
      </Avatar>

      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Text
            className="shrink text-base font-semibold text-card-foreground"
            numberOfLines={1}
          >
            {item.full_name || item.email}
          </Text>
          {isSelf && (
            <Badge variant="outline" className="px-1.5 py-0">
              <Text className="text-[10px] text-muted-foreground">You</Text>
            </Badge>
          )}
        </View>

        {Boolean(item.full_name) && (
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {item.email}
          </Text>
        )}

        <View className="mt-1.5 flex-row flex-wrap items-center gap-1.5">
          <Badge className={`px-2 py-0.5 ${statusBadge.bg}`}>
            <Text className={`text-[11px] font-semibold ${statusBadge.text}`}>
              {statusBadge.label}
            </Text>
          </Badge>

          {item.status !== 'pending' && (
            <Badge className={`px-2 py-0.5 ${roleBadge.bg}`}>
              <Text className={`text-[11px] font-semibold ${roleBadge.text}`}>
                {formatRoleLabel(item.role)}
              </Text>
            </Badge>
          )}

          {Boolean(item.note) && (
            <Text className="text-xs text-muted-foreground" numberOfLines={1}>
              • {item.note}
            </Text>
          )}
        </View>
      </View>

      {item.status === 'pending' && !isSelf ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onQuickApprove(item);
          }}
          disabled={isApproving}
          className="flex-row items-center gap-1.5 rounded-lg bg-primary px-3 py-2 active:bg-primary/90"
        >
          {isApproving ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <UserCheck size={14} color={colors.primaryForeground} />
          )}
          <Text className="text-xs font-bold text-primary-foreground">Approve</Text>
        </Pressable>
      ) : (
        <ChevronRight size={18} color="#71717a" />
      )}
    </Pressable>
  );
}

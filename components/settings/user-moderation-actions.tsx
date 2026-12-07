import { Ban, Clock, Trash2, UserX } from 'lucide-react-native';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { UserAccessStatus } from '@/context/auth-context';

export type UserModerationActionsProps = {
  status: UserAccessStatus;
  isSubmitting: boolean;
  onUnapprove: () => void;
  onUnbanToPending: () => void;
  onBan: () => void;
  onDelete: () => void;
};

export function UserModerationActions({
  status,
  isSubmitting,
  onUnapprove,
  onUnbanToPending,
  onBan,
  onDelete,
}: UserModerationActionsProps) {
  return (
    <View className="gap-2">
      <Text className="text-xs font-semibold uppercase text-muted-foreground">
        Account Actions
      </Text>

      <View className="flex-row flex-wrap gap-2">
        {status === 'approved' && (
          <Button
            size="sm"
            variant="outline"
            disabled={isSubmitting}
            onPress={onUnapprove}
            className="flex-1 flex-row items-center justify-center gap-1.5"
          >
            <UserX size={14} color="#f59e0b" />
            <Text className="text-xs font-semibold text-amber-500">Unapprove</Text>
          </Button>
        )}

        {status === 'banned' && (
          <Button
            size="sm"
            variant="outline"
            disabled={isSubmitting}
            onPress={onUnbanToPending}
            className="flex-1 flex-row items-center justify-center gap-1.5"
          >
            <Clock size={14} color="#f59e0b" />
            <Text className="text-xs font-semibold text-amber-500">
              Unban (Pending)
            </Text>
          </Button>
        )}

        {status !== 'banned' && (
          <Button
            size="sm"
            variant="outline"
            disabled={isSubmitting}
            onPress={onBan}
            className="flex-1 flex-row items-center justify-center gap-1.5 border-destructive/40"
          >
            <Ban size={14} color="#ef4444" />
            <Text className="text-xs font-semibold text-destructive">Ban</Text>
          </Button>
        )}

        <Button
          size="sm"
          variant="destructive"
          disabled={isSubmitting}
          onPress={onDelete}
          className="flex-1 flex-row items-center justify-center gap-1.5"
        >
          <Trash2 size={14} color="#ffffff" />
          <Text className="text-xs font-semibold text-white">Delete</Text>
        </Button>
      </View>
    </View>
  );
}

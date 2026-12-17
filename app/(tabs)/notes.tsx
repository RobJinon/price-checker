import { ClipboardList } from 'lucide-react-native';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { Text } from '@/components/ui/text';
import { useNotes } from '@/context/notes-context';

/**
 * Step 4 route stub so the swipe-up Lists & Notes destination is immediately navigable.
 * Replaced with the full Google Keep-inspired workspace in Step 5.
 */
export default function NotesScreen() {
  const { notes, pendingInvitesCount } = useNotes();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader
        eyebrow={`Lists & Notes • ${notes.length} items`}
        title="All Lists & Notes"
        icon={ClipboardList}
      />
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-center text-base text-foreground">Lists & Notes Ready</Text>
        <Text className="mt-1.5 text-center text-xs text-muted-foreground">
          {pendingInvitesCount > 0
            ? `${pendingInvitesCount} pending collaboration invite(s) detected.`
            : 'Full Lists & Notes feed, sidebar drawer, and editor arrive in Steps 5–8.'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

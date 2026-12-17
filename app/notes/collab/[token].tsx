import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { CollabInviteJoinDialog } from '@/components/notes/collab-invite-join-dialog';

export default function CollabInviteDeepLinkScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const resolvedToken = typeof token === 'string' && token.trim() ? token.trim().toUpperCase() : null;

  const navigateToNotes = (joinedNoteId?: string) => {
    router.replace({
      pathname: '/(tabs)/notes',
      params: joinedNoteId ? { view: 'shared', noteId: joinedNoteId } : { view: 'shared' },
    } as unknown as Href);
  };

  return (
    <View className="flex-1 bg-background">
      <CollabInviteJoinDialog
        token={resolvedToken}
        sourceLabel="Invite Deep Link"
        onClose={() => navigateToNotes()}
        onJoined={(noteId) => navigateToNotes(noteId)}
      />
    </View>
  );
}

import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { SharedNoteImportDialog } from '@/components/notes/shared-note-import-dialog';

export default function ShareNoteDeepLinkScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const resolvedToken = typeof token === 'string' && token.trim() ? token.trim().toUpperCase() : null;

  const navigateToNotes = (importedNoteId?: string) => {
    router.replace({
      pathname: '/(tabs)/notes',
      params: importedNoteId ? { noteId: importedNoteId } : undefined,
    } as unknown as Href);
  };

  return (
    <View className="flex-1 bg-background">
      <SharedNoteImportDialog
        token={resolvedToken}
        sourceLabel="Deep Link"
        onClose={() => navigateToNotes()}
        onImported={(note) => navigateToNotes(note.id)}
      />
    </View>
  );
}

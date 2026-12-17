import { Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useNotes } from '@/context/notes-context';
import { useAppTheme } from '@/context/theme-context';
import { NoteItem, NotePresencePeer } from '@/data/notes-types';
import { isNoteCollaborative, isNoteOwner } from '@/lib/notes-helpers';

type NotePresenceBarProps = {
  note: NoteItem;
  onPress: () => void;
};

export function NotePresenceBar({ note, onPress }: NotePresenceBarProps) {
  const { colors } = useAppTheme();
  const { canSyncCloud, subscribeToNotePresence } = useNotes();
  const [activePeers, setActivePeers] = useState<NotePresencePeer[]>([]);

  const collaborative = isNoteCollaborative(note);
  const owner = isNoteOwner(note);

  useEffect(() => {
    if (!canSyncCloud || !collaborative || note.status === 'trashed') {
      setActivePeers([]);
      return;
    }
    return subscribeToNotePresence(note.id, setActivePeers);
  }, [canSyncCloud, collaborative, note.id, note.status, subscribeToNotePresence]);

  if (!canSyncCloud || !collaborative || note.status === 'trashed') {
    return null;
  }

  const totalMembers = note.collaborators.length + (owner ? 0 : 1);
  const firstNames = activePeers.map((p) => p.displayName.split(' ')[0] || 'Collaborator');

  const statusLabel =
    firstNames.length === 1
      ? `${firstNames[0]} is active here right now`
      : firstNames.length === 2
        ? `${firstNames[0]} & ${firstNames[1]} are active now`
        : firstNames.length > 2
          ? `${firstNames[0]} & ${firstNames.length - 1} others are active now`
          : `Live collab • ${totalMembers} ${totalMembers === 1 ? 'person' : 'people'}${
              !owner ? ` (Owner: ${note.ownerName})` : ''
            }`;

  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center justify-between gap-2 border-b border-border/60 bg-primary/10 px-4 py-2 active:opacity-80"
    >
      <View className="flex-1 flex-row items-center gap-2">
        <View
          className={`h-2 w-2 rounded-full ${
            activePeers.length > 0 ? 'bg-emerald-500' : 'bg-primary'
          }`}
        />
        <Text className="flex-1 text-xs text-brand-text" numberOfLines={1}>
          {statusLabel}
        </Text>
      </View>
      <Users size={14} color={colors.brandText} />
    </Pressable>
  );
}

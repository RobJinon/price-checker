import { Portal } from '@rn-primitives/portal';
import * as Haptics from 'expo-haptics';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Link2,
  Mail,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';
import { NoteItem, NoteLabel, NotesNavView } from '@/data/notes-types';
import { isNoteCollaborative } from '@/lib/notes-helpers';

const DRAWER_WIDTH = 292;

type NotesSidebarDrawerProps = {
  open: boolean;
  navView: NotesNavView;
  notes: NoteItem[];
  labels: NoteLabel[];
  pendingInvitesCount: number;
  canSyncCloud: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  pendingOpsCount: number;
  lastSyncedAt: string | null;
  onClose: () => void;
  onSelectView: (view: NotesNavView) => void;
  onOpenLabelManager: (focusCreate?: boolean) => void;
  onOpenImportByCode: () => void;
  onOpenScannerQr: () => void;
  onOpenBackupTools: () => void;
  onManualSync: () => void;
};

function formatSyncSummary(params: {
  canSyncCloud: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  pendingOpsCount: number;
  lastSyncedAt: string | null;
}): { dotClass: string; text: string } {
  if (!params.canSyncCloud) {
    return { dotClass: 'bg-amber-500', text: 'Local-only (approval needed)' };
  }
  if (params.isSyncing) {
    return { dotClass: 'bg-primary', text: 'Syncing with cloud...' };
  }
  if (!params.isOnline) {
    return {
      dotClass: 'bg-amber-500',
      text:
        params.pendingOpsCount > 0
          ? `Offline • ${params.pendingOpsCount} queued`
          : 'Offline mode',
    };
  }
  if (params.pendingOpsCount > 0) {
    return { dotClass: 'bg-amber-500', text: `${params.pendingOpsCount} pending sync` };
  }
  if (params.lastSyncedAt) {
    const time = new Date(params.lastSyncedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return { dotClass: 'bg-emerald-500', text: `Synced • ${time}` };
  }
  return { dotClass: 'bg-emerald-500', text: 'Cloud sync ready' };
}

export function NotesSidebarDrawer({
  open,
  navView,
  notes,
  labels,
  pendingInvitesCount,
  canSyncCloud,
  isOnline,
  isSyncing,
  pendingOpsCount,
  lastSyncedAt,
  onClose,
  onSelectView,
  onOpenLabelManager,
  onOpenImportByCode,
  onOpenScannerQr,
  onOpenBackupTools,
  onManualSync,
}: NotesSidebarDrawerProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();

  const [mounted, setMounted] = useState(open);
  const [labelsCollapsed, setLabelsCollapsed] = useState(false);
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    if (open) {
      setMounted(true);
      progress.value = withTiming(1, { duration: 220 });
    } else {
      progress.value = withTiming(0, { duration: 180 });
      const timer = setTimeout(() => setMounted(false), 190);
      return () => clearTimeout(timer);
    }
  }, [open, progress]);

  const drawerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.value, [0, 1], [-DRAWER_WIDTH, 0]) }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1]),
  }));

  const swipeCloseGesture = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-16, 16])
    .failOffsetY([-20, 20])
    .onUpdate((event) => {
      if (event.translationX < 0) {
        progress.value = Math.max(0, 1 + event.translationX / DRAWER_WIDTH);
      }
    })
    .onEnd((event) => {
      if (event.velocityX < -350 || progress.value < 0.6) {
        onClose();
      } else {
        progress.value = withTiming(1, { duration: 160 });
      }
    });

  useEffect(() => {
    if (Platform.OS !== 'android' || !open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  if (!mounted) return null;

  const activeCount = notes.filter((n) => n.status === 'active').length;
  const sharedCount = notes.filter((n) => n.status === 'active' && isNoteCollaborative(n)).length;
  const archiveCount = notes.filter((n) => n.status === 'archived').length;
  const trashCount = notes.filter((n) => n.status === 'trashed').length;

  const syncInfo = formatSyncSummary({
    canSyncCloud,
    isOnline,
    isSyncing,
    pendingOpsCount,
    lastSyncedAt,
  });

  const handleSelect = (nextView: NotesNavView) => {
    void Haptics.selectionAsync();
    onSelectView(nextView);
    onClose();
  };

  return (
    <Portal name="notes-sidebar-drawer">
      <View style={StyleSheet.absoluteFill} className="flex-row">
        {/* Backdrop */}
          <Animated.View
            style={[backdropAnimatedStyle, { position: 'absolute', inset: 0 }]}
            className="bg-black/50"
          >
            <Pressable
              onPress={onClose}
              accessibilityLabel="Close menu"
              className="flex-1"
            />
          </Animated.View>

          {/* Slide-Over Drawer Panel */}
          <GestureDetector gesture={swipeCloseGesture}>
            <Animated.View
              style={[
                drawerAnimatedStyle,
                {
                  width: DRAWER_WIDTH,
                  backgroundColor: colors.card,
                  borderRightColor: colors.border,
                  paddingTop: Math.max(insets.top, 12),
                  paddingBottom: Math.max(insets.bottom, 12),
                },
              ]}
              className="h-full border-r shadow-2xl"
            >
              {/* Drawer Header */}
              <View className="flex-row items-center justify-between border-b border-border/70 px-4 pb-3 pt-1">
                <View>
                  <Text className="text-[10px] font-bold uppercase tracking-widest text-brand-text">
                    Price Checker
                  </Text>
                  <Text className="text-base font-extrabold text-foreground">
                    Lists &amp; Notes
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={8}
                  accessibilityLabel="Close menu"
                  className="h-8 w-8 items-center justify-center rounded-xl bg-secondary active:opacity-75"
                >
                  <X size={16} color={colors.mutedForeground} />
                </Pressable>
              </View>

              {/* Drawer Scrollable Navigation */}
              <ScrollView
                className="flex-1"
                contentContainerClassName="px-2.5 py-3 gap-1"
                showsVerticalScrollIndicator={false}
              >
                <DrawerRow
                  icon={ClipboardList}
                  label="All Lists & Notes"
                  count={activeCount}
                  active={navView === 'all'}
                  onPress={() => handleSelect('all')}
                />
                <DrawerRow
                  icon={Users}
                  label="Shared & Live Collab"
                  count={sharedCount}
                  active={navView === 'shared'}
                  onPress={() => handleSelect('shared')}
                />
                <DrawerRow
                  icon={Mail}
                  label="Pending Invites"
                  badgeCount={pendingInvitesCount}
                  active={navView === 'invites'}
                  onPress={() => handleSelect('invites')}
                />

                <Separator className="my-2" />

                {/* Collapsible Labels Subsection */}
                <View className="flex-row items-center justify-between px-2 py-1">
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setLabelsCollapsed((prev) => !prev);
                    }}
                    className="flex-row items-center gap-1 active:opacity-70"
                  >
                    {labelsCollapsed ? (
                      <ChevronRight size={14} color={colors.mutedForeground} />
                    ) : (
                      <ChevronDown size={14} color={colors.mutedForeground} />
                    )}
                    <Text className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Labels ({labels.length})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                      onOpenLabelManager(false);
                    }}
                    hitSlop={8}
                    className="flex-row items-center gap-1 active:opacity-70"
                  >
                    <Pencil size={12} color={colors.brandText} />
                    <Text className="text-xs text-brand-text">Edit</Text>
                  </Pressable>
                </View>

                {!labelsCollapsed ? (
                  <View className="gap-0.5">
                    {labels.map((label) => {
                      const labelNoteCount = notes.filter(
                        (n) => n.status === 'active' && n.labelIds.includes(label.id)
                      ).length;
                      return (
                        <DrawerRow
                          key={label.id}
                          icon={Tag}
                          label={label.name}
                          count={labelNoteCount}
                          active={navView === `label:${label.id}`}
                          onPress={() => handleSelect(`label:${label.id}`)}
                        />
                      );
                    })}

                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        onClose();
                        onOpenLabelManager(true);
                      }}
                      className="flex-row items-center gap-2.5 rounded-xl px-3 py-2.5 active:bg-secondary"
                    >
                      <Plus size={16} color={colors.brandText} />
                      <Text className="text-sm text-brand-text">Create new label</Text>
                    </Pressable>
                  </View>
                ) : null}

                <Separator className="my-2" />

                <DrawerRow
                  icon={Archive}
                  label="Archive"
                  count={archiveCount}
                  active={navView === 'archive'}
                  onPress={() => handleSelect('archive')}
                />
                <DrawerRow
                  icon={Trash2}
                  label="Trash"
                  count={trashCount}
                  active={navView === 'trash'}
                  onPress={() => handleSelect('trash')}
                />

                <Separator className="my-2" />

                {/* Sharing, Remote Code & Backup Actions */}
                <DrawerRow
                  icon={Link2}
                  label="Import / Join by Link or Code"
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onClose();
                    onOpenImportByCode();
                  }}
                />
                <DrawerRow
                  icon={QrCode}
                  label="Scan Share / Invite QR"
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onClose();
                    onOpenScannerQr();
                  }}
                />
                <DrawerRow
                  icon={Download}
                  label="Export & Import Backup"
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onClose();
                    onOpenBackupTools();
                  }}
                />
              </ScrollView>

              {/* Drawer Sync Footer */}
              <View className="border-t border-border/70 bg-secondary/50 px-3.5 pt-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1 flex-row items-center gap-2">
                    <View className={`h-2 w-2 rounded-full ${syncInfo.dotClass}`} />
                    <Text className="flex-1 text-xs text-foreground" numberOfLines={1}>
                      {syncInfo.text}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onManualSync();
                    }}
                    disabled={isSyncing}
                    className="flex-row items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 active:opacity-80"
                  >
                    {isSyncing ? (
                      <ActivityIndicator size="small" color={colors.primaryForeground} />
                    ) : (
                      <RefreshCw size={12} color={colors.primaryForeground} />
                    )}
                    <Text className="text-xs text-primary-foreground">Sync</Text>
                  </Pressable>
                </View>
              </View>
            </Animated.View>
          </GestureDetector>
      </View>
    </Portal>
  );
}

function DrawerRow({
  icon: IconComponent,
  label,
  count,
  badgeCount,
  active,
  onPress,
}: {
  icon: typeof ClipboardList;
  label: string;
  count?: number;
  badgeCount?: number;
  active?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      onPress={onPress}
      className={`flex-row items-center justify-between gap-2 rounded-xl px-3 py-2.5 active:opacity-80 ${
        active ? 'bg-primary/15' : 'bg-transparent'
      }`}
    >
      <View className="flex-1 flex-row items-center gap-2.5">
        <IconComponent
          size={17}
          color={active ? colors.brandText : colors.mutedForeground}
        />
        <Text
          className={`flex-1 text-sm ${active ? 'text-brand-text' : 'text-foreground'}`}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>

      {badgeCount && badgeCount > 0 ? (
        <View className="h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5">
          <Text className="text-[10px] font-bold leading-none text-white">
            {badgeCount > 99 ? '99+' : String(badgeCount)}
          </Text>
        </View>
      ) : count !== undefined && count > 0 ? (
        <Text className="text-xs text-muted-foreground">{count}</Text>
      ) : null}
    </Pressable>
  );
}

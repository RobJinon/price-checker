import { ClipboardList, type LucideIcon } from 'lucide-react-native';

export type PrimaryTabName = 'cart' | 'products' | 'index' | 'stores' | 'settings';

export type OverflowBadgeKey = 'pendingNoteInvites';

export type OverflowTabDestination = {
  /** Expo Router screen name inside app/(tabs)/ */
  routeName: string;
  /** Visible label shown directly below the icon (same 11px scale as main tabs). */
  label: string;
  /** Lucide icon component rendered at the same 24px size as main tabs. */
  icon: LucideIcon;
  /** Optional dynamic numeric badge key resolved by ExpandableTabBar. */
  badgeKey?: OverflowBadgeKey;
};

/** Ordered list of the 5 primary bottom tabs displayed in the collapsed bar. */
export const PRIMARY_TAB_NAMES: readonly PrimaryTabName[] = [
  'cart',
  'products',
  'index',
  'stores',
  'settings',
] as const;

/**
 * Extensible registry for swipe-up overflow destinations.
 * Add future features here and register a corresponding `href: null` screen in `app/(tabs)/_layout.tsx`.
 */
export const OVERFLOW_TAB_DESTINATIONS: readonly OverflowTabDestination[] = [
  {
    routeName: 'notes',
    label: 'Lists & Notes',
    icon: ClipboardList,
    badgeKey: 'pendingNoteInvites',
  },
] as const;

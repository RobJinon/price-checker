import { type UpdateInfo, UpdateInfoType } from 'expo-updates';

export type AppUpdatePhase =
  | 'idle'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'restarting'
  | 'error';

export type AppUpdateCheckStatus =
  | 'idle'
  | 'up-to-date'
  | 'available'
  | 'ready'
  | 'unavailable'
  | 'error';

/**
 * Minimum interval between automatic foreground update checks (10 minutes).
 * Prevents redundant EAS requests on quick app switches or OAuth redirects.
 */
export const FOREGROUND_CHECK_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Threshold above which a Wi-Fi recommendation is shown to mobile-data users (20 MB).
 */
export const LARGE_UPDATE_SIZE_BYTES = 20 * 1024 * 1024;

export type UpdateSizeEstimate = {
  totalBytes: number;
  changedFilesCount: number;
  isPartial: boolean;
};

/**
 * Formats byte counts into compact B / KB / MB labels for mobile-data clarity.
 */
export function formatUpdateBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024) {
    return `${Math.max(1, Math.round(bytes))} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Returns true when an update meets or exceeds the 20 MB Wi-Fi advisory threshold.
 */
export function isLargeUpdateSize(totalBytes?: number | null): boolean {
  return typeof totalBytes === 'number' && totalBytes >= LARGE_UPDATE_SIZE_BYTES;
}

/**
 * Formats changed asset count for display inside the update details card.
 */
export function formatChangedFilesLabel(count: number): string {
  return count === 1 ? '1 file changed' : `${count} files changed`;
}

/**
 * Returns a stable session key identifying an update or rollback directive
 * so dismissing an update prompt can be remembered per update target.
 */
export function getUpdateTargetKey(info?: UpdateInfo | null): string | null {
  if (!info) return null;
  if (info.type === UpdateInfoType.ROLLBACK) {
    return `rollback:${info.createdAt.toISOString()}`;
  }
  return info.updateId || `update:${info.createdAt.toISOString()}`;
}

/**
 * Returns true when the update info represents an embedded rollback directive.
 */
export function isRollbackUpdate(info?: UpdateInfo | null): boolean {
  return info?.type === UpdateInfoType.ROLLBACK;
}

/**
 * Converts expo-updates normalized download progress (0..1) into an integer
 * percentage (0..100), or null when unavailable.
 */
export function normalizeDownloadProgress(progress?: number | null): number | null {
  if (typeof progress !== 'number' || Number.isNaN(progress)) {
    return null;
  }
  const clamped = Math.min(1, Math.max(0, progress));
  return Math.round(clamped * 100);
}

/**
 * Formats an update ID or launch state into a concise label for Settings.
 */
export function formatShortUpdateId(
  updateId?: string | null,
  isEmbeddedLaunch?: boolean
): string {
  if (isEmbeddedLaunch) {
    return 'Embedded build';
  }
  if (updateId && updateId.trim().length > 0) {
    return updateId.trim().slice(0, 8);
  }
  return 'Local build';
}

function capitalizeWord(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

/**
 * Formats the EAS channel or app variant for display in Settings.
 */
export function formatAppVariantLabel(
  variant?: string | null,
  channel?: string | null
): string {
  if (channel && channel.trim().length > 0) {
    return capitalizeWord(channel);
  }

  switch (variant?.trim().toLowerCase()) {
    case 'alpha':
      return 'Alpha';
    case 'development':
      return 'Development';
    case 'production':
      return 'Production';
    default:
      return variant && variant.trim().length > 0
        ? capitalizeWord(variant)
        : 'Standard';
  }
}

const DEFAULT_UPDATE_ERROR_MESSAGE =
  'Unable to complete the update right now. Please check your internet connection and try again.';

/**
 * Normalizes expo-updates errors into concise, user-friendly messages.
 */
export function formatUpdateErrorMessage(
  error: unknown,
  fallback = DEFAULT_UPDATE_ERROR_MESSAGE
): string {
  const raw =
    error instanceof Error
      ? error.message.trim()
      : typeof error === 'string'
        ? error.trim()
        : '';

  if (!raw) {
    return fallback;
  }

  const lower = raw.toLowerCase();
  if (
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('internet') ||
    lower.includes('unreachable') ||
    lower.includes('unable to resolve host') ||
    lower.includes('failed to connect')
  ) {
    return 'No internet connection or update server is unreachable. Please check your connection and try again.';
  }

  if (lower.includes('timeout') || lower.includes('timed out')) {
    return 'The update request timed out. Please try again on a stable connection.';
  }

  if (lower.includes('failed to download') || lower.includes('download')) {
    return 'Could not download the update files. Please check your connection and try again.';
  }

  if (raw.length > 160 || lower.includes('exception') || lower.includes('stacktrace')) {
    return fallback;
  }

  return raw;
}

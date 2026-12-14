import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import * as Updates from 'expo-updates';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { useAppTheme } from '@/context/theme-context';
import {
  FOREGROUND_CHECK_COOLDOWN_MS,
  formatUpdateErrorMessage,
  getUpdateTargetKey,
  isRollbackUpdate,
  normalizeDownloadProgress,
} from '@/lib/app-update-helpers';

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

export type AppUpdateFailedAction = 'download' | 'restart' | 'check' | null;

export type AppUpdateContextValue = {
  phase: AppUpdatePhase;
  isDialogOpen: boolean;
  canDismissDialog: boolean;
  downloadPercent: number | null;
  errorMessage: string | null;
  lastFailedAction: AppUpdateFailedAction;
  isRollback: boolean;
  isPreviewMode: boolean;

  isUpdatesSupported: boolean;
  isChecking: boolean;
  isManualChecking: boolean;
  isStartupProcedureRunning: boolean;
  hasAvailableUpdate: boolean;
  hasPendingUpdate: boolean;
  lastCheckedAt: Date | null;
  lastCheckStatus: AppUpdateCheckStatus;
  checkErrorMessage: string | null;
  appVersion: string;
  appVariant: string | null;
  channel: string | null;
  runtimeVersion: string | null;
  currentUpdateId: string | null;
  isEmbeddedLaunch: boolean;

  checkForUpdate: (options?: { userInitiated?: boolean }) => Promise<void>;
  downloadUpdate: () => Promise<void>;
  restartToApply: () => Promise<void>;
  retryFailedAction: () => Promise<void>;
  openUpdateDialog: () => void;
  dismissPrompt: () => void;
  startDevPreview: () => void;
  startDevErrorPreview: () => void;
};

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);

const isUpdatesSupported =
  !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled;

export function AppUpdateProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const updates = Updates.useUpdates();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [phase, setPhase] = useState<AppUpdatePhase>('idle');
  const [dismissedTargetKey, setDismissedTargetKey] = useState<string | null>(
    null
  );
  const [manualTargetKey, setManualTargetKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] =
    useState<AppUpdateFailedAction>(null);
  const [isManualChecking, setIsManualChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(
    () => updates.lastCheckForUpdateTimeSinceRestart ?? null
  );
  const [lastCheckStatus, setLastCheckStatus] =
    useState<AppUpdateCheckStatus>(() =>
      isUpdatesSupported ? 'idle' : 'unavailable'
    );
  const [checkErrorMessage, setCheckErrorMessage] = useState<string | null>(
    null
  );
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [manualRollbackFlag, setManualRollbackFlag] = useState(false);

  const isCheckingRef = useRef(false);
  const isDownloadingRef = useRef(false);
  const isRestartingRef = useRef(false);
  const hasRunInitialCheckRef = useRef(false);
  const lastAutoCheckAtRef = useRef<number>(
    updates.lastCheckForUpdateTimeSinceRestart?.getTime() ?? 0
  );
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const previewTimersRef = useRef<{
    interval: ReturnType<typeof setInterval> | null;
    timeout: ReturnType<typeof setTimeout> | null;
  }>({ interval: null, timeout: null });

  const clearPreviewTimers = useCallback(() => {
    if (previewTimersRef.current.interval) {
      clearInterval(previewTimersRef.current.interval);
      previewTimersRef.current.interval = null;
    }
    if (previewTimersRef.current.timeout) {
      clearTimeout(previewTimersRef.current.timeout);
      previewTimersRef.current.timeout = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPreviewTimers();
    };
  }, [clearPreviewTimers]);

  const activeUpdateInfo =
    updates.downloadedUpdate ?? updates.availableUpdate ?? null;
  const nativeTargetKey = getUpdateTargetKey(activeUpdateInfo);
  const activeTargetKey = nativeTargetKey ?? manualTargetKey;

  useEffect(() => {
    if (!updates.lastCheckForUpdateTimeSinceRestart) return;
    setLastCheckedAt(updates.lastCheckForUpdateTimeSinceRestart);
    lastAutoCheckAtRef.current = Math.max(
      lastAutoCheckAtRef.current,
      updates.lastCheckForUpdateTimeSinceRestart.getTime()
    );
  }, [updates.lastCheckForUpdateTimeSinceRestart]);

  // React to native expo-updates state transitions (handles both ON_LOAD startup
  // downloads on existing builds and JS-initiated check/download flows).
  useEffect(() => {
    if (!isUpdatesSupported || isPreviewMode) return;

    if (updates.isUpdatePending) {
      setLastCheckStatus('ready');

      if (phase === 'downloading' || isDownloadingRef.current) {
        isDownloadingRef.current = false;
        setErrorMessage(null);
        setLastFailedAction(null);
        setPhase('ready');
        setIsDialogOpen(true);
        return;
      }

      if (phase !== 'restarting' && phase !== 'ready') {
        const shouldOpen =
          activeTargetKey === null
            ? dismissedTargetKey === null
            : dismissedTargetKey !== activeTargetKey;

        if (shouldOpen) {
          setErrorMessage(null);
          setLastFailedAction(null);
          setPhase('ready');
          setIsDialogOpen(true);
        }
      }
      return;
    }

    if (updates.isUpdateAvailable && !updates.isDownloading) {
      setLastCheckStatus('available');

      if (phase === 'idle') {
        const shouldOpen =
          activeTargetKey === null
            ? dismissedTargetKey === null
            : dismissedTargetKey !== activeTargetKey;

        if (shouldOpen) {
          setErrorMessage(null);
          setLastFailedAction(null);
          setPhase('available');
          setIsDialogOpen(true);
        }
      }
    }
  }, [
    activeTargetKey,
    dismissedTargetKey,
    isPreviewMode,
    phase,
    updates.isDownloading,
    updates.isUpdateAvailable,
    updates.isUpdatePending,
  ]);

  const checkForUpdate = useCallback(
    async (options?: { userInitiated?: boolean }) => {
      const userInitiated = Boolean(options?.userInitiated);

      if (!isUpdatesSupported) {
        setLastCheckStatus('unavailable');
        return;
      }

      if (
        isCheckingRef.current ||
        isDownloadingRef.current ||
        isRestartingRef.current
      ) {
        return;
      }

      if (updates.isUpdatePending) {
        const now = new Date();
        setLastCheckedAt(now);
        setLastCheckStatus('ready');
        if (userInitiated) {
          setErrorMessage(null);
          setLastFailedAction(null);
          setPhase('ready');
          setIsDialogOpen(true);
        }
        return;
      }

      if (updates.isUpdateAvailable && userInitiated) {
        setLastCheckStatus('available');
        setErrorMessage(null);
        setLastFailedAction(null);
        setPhase('available');
        setIsDialogOpen(true);
        return;
      }

      isCheckingRef.current = true;
      if (userInitiated) {
        setIsManualChecking(true);
        setCheckErrorMessage(null);
      }

      try {
        const result = await Updates.checkForUpdateAsync();
        const now = Date.now();
        lastAutoCheckAtRef.current = now;
        setLastCheckedAt(new Date(now));

        if (result.isAvailable || result.isRollBackToEmbedded) {
          setManualRollbackFlag(Boolean(result.isRollBackToEmbedded));
          setLastCheckStatus('available');

          const manifestId =
            result.isAvailable &&
            result.manifest &&
            'id' in result.manifest &&
            typeof result.manifest.id === 'string'
              ? result.manifest.id
              : null;
          const targetKey = result.isRollBackToEmbedded
            ? 'rollback:pending'
            : (manifestId ?? activeTargetKey);

          if (targetKey && !nativeTargetKey) {
            setManualTargetKey(targetKey);
          }

          const shouldOpen =
            userInitiated ||
            !dismissedTargetKey ||
            (Boolean(targetKey) && dismissedTargetKey !== targetKey);

          if (shouldOpen) {
            setErrorMessage(null);
            setLastFailedAction(null);
            setPhase('available');
            setIsDialogOpen(true);
          }
        } else {
          setManualRollbackFlag(false);
          setManualTargetKey(null);
          setLastCheckStatus('up-to-date');
        }
      } catch (error) {
        if (userInitiated) {
          const message = formatUpdateErrorMessage(
            error,
            'Could not check for updates. Please check your internet connection and try again.'
          );
          setCheckErrorMessage(message);
          setLastCheckStatus('error');
        } else {
          console.warn('Background update check failed:', error);
        }
      } finally {
        isCheckingRef.current = false;
        if (userInitiated) {
          setIsManualChecking(false);
        }
      }
    },
    [
      activeTargetKey,
      dismissedTargetKey,
      nativeTargetKey,
      updates.isUpdateAvailable,
      updates.isUpdatePending,
    ]
  );

  // Run one initial check after native startup finishes if no check has run yet.
  useEffect(() => {
    if (!isUpdatesSupported || updates.isStartupProcedureRunning) return;
    if (hasRunInitialCheckRef.current) return;

    hasRunInitialCheckRef.current = true;
    if (
      !updates.isUpdatePending &&
      !updates.isUpdateAvailable &&
      !updates.lastCheckForUpdateTimeSinceRestart
    ) {
      void checkForUpdate({ userInitiated: false });
    }
  }, [
    checkForUpdate,
    updates.isStartupProcedureRunning,
    updates.isUpdateAvailable,
    updates.isUpdatePending,
    updates.lastCheckForUpdateTimeSinceRestart,
  ]);

  // Throttled foreground check when returning from background/inactive.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextState;

      const resumed =
        (previousState === 'background' || previousState === 'inactive') &&
        nextState === 'active';

      if (!resumed) return;
      if (
        !isUpdatesSupported ||
        isPreviewMode ||
        updates.isStartupProcedureRunning ||
        updates.isUpdatePending ||
        isCheckingRef.current ||
        isDownloadingRef.current ||
        isRestartingRef.current
      ) {
        return;
      }

      if (Date.now() - lastAutoCheckAtRef.current < FOREGROUND_CHECK_COOLDOWN_MS) {
        return;
      }

      void checkForUpdate({ userInitiated: false });
    });

    return () => {
      subscription.remove();
    };
  }, [
    checkForUpdate,
    isPreviewMode,
    updates.isStartupProcedureRunning,
    updates.isUpdatePending,
  ]);

  const downloadUpdate = useCallback(async () => {
    if (__DEV__ && isPreviewMode) {
      clearPreviewTimers();
      setErrorMessage(null);
      setLastFailedAction(null);
      setPreviewProgress(0);
      setPhase('downloading');
      setIsDialogOpen(true);

      previewTimersRef.current.interval = setInterval(() => {
        setPreviewProgress((current) => {
          const next = Math.min(100, current + 14);
          if (next >= 100) {
            clearPreviewTimers();
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Success
            );
            setPhase('ready');
          }
          return next;
        });
      }, 180);
      return;
    }

    if (
      !isUpdatesSupported ||
      isDownloadingRef.current ||
      isRestartingRef.current
    ) {
      return;
    }

    if (updates.isUpdatePending) {
      setErrorMessage(null);
      setLastFailedAction(null);
      setLastCheckStatus('ready');
      setPhase('ready');
      setIsDialogOpen(true);
      return;
    }

    isDownloadingRef.current = true;
    setErrorMessage(null);
    setLastFailedAction(null);
    setPhase('downloading');
    setIsDialogOpen(true);

    try {
      const result = await Updates.fetchUpdateAsync();
      if (result.isNew || result.isRollBackToEmbedded) {
        setLastCheckStatus('ready');
        setPhase('ready');
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success
        );
      } else {
        setErrorMessage(
          'No new update package was downloaded. Please try checking again.'
        );
        setLastFailedAction('download');
        setPhase('error');
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning
        );
      }
    } catch (error) {
      setErrorMessage(formatUpdateErrorMessage(error));
      setLastFailedAction('download');
      setPhase('error');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } finally {
      isDownloadingRef.current = false;
    }
  }, [clearPreviewTimers, isPreviewMode, updates.isUpdatePending]);

  const restartToApply = useCallback(async () => {
    if (__DEV__ && isPreviewMode) {
      clearPreviewTimers();
      setErrorMessage(null);
      setLastFailedAction(null);
      setPhase('restarting');
      setIsDialogOpen(true);

      previewTimersRef.current.timeout = setTimeout(() => {
        clearPreviewTimers();
        setIsDialogOpen(false);
        setPhase('idle');
        setIsPreviewMode(false);
        setPreviewProgress(0);
      }, 1200);
      return;
    }

    if (!isUpdatesSupported || isRestartingRef.current) {
      return;
    }

    isRestartingRef.current = true;
    setErrorMessage(null);
    setLastFailedAction(null);
    setPhase('restarting');
    setIsDialogOpen(true);

    try {
      await Updates.reloadAsync({
        reloadScreenOptions: {
          backgroundColor: colors.background,
          fade: true,
          spinner: {
            enabled: true,
            color: colors.primary,
            size: 'medium',
          },
        },
      });
    } catch (error) {
      isRestartingRef.current = false;
      setErrorMessage(
        formatUpdateErrorMessage(
          error,
          'Could not restart the app automatically. Please close and reopen the app to apply the update.'
        )
      );
      setLastFailedAction('restart');
      setPhase('error');
    }
  }, [clearPreviewTimers, colors.background, colors.primary, isPreviewMode]);

  const retryFailedAction = useCallback(async () => {
    if (lastFailedAction === 'restart') {
      await restartToApply();
      return;
    }
    if (lastFailedAction === 'check') {
      await checkForUpdate({ userInitiated: true });
      return;
    }
    await downloadUpdate();
  }, [checkForUpdate, downloadUpdate, lastFailedAction, restartToApply]);

  const openUpdateDialog = useCallback(() => {
    if (updates.isUpdatePending) {
      setErrorMessage(null);
      setLastFailedAction(null);
      setPhase('ready');
      setIsDialogOpen(true);
      return;
    }
    if (updates.isUpdateAvailable) {
      setErrorMessage(null);
      setLastFailedAction(null);
      setPhase('available');
      setIsDialogOpen(true);
    }
  }, [updates.isUpdateAvailable, updates.isUpdatePending]);

  const dismissPrompt = useCallback(() => {
    if (phase === 'downloading' || phase === 'restarting') {
      return;
    }

    clearPreviewTimers();
    if (isPreviewMode) {
      setIsPreviewMode(false);
      setPreviewProgress(0);
    } else if (activeTargetKey) {
      setDismissedTargetKey(activeTargetKey);
    }

    setIsDialogOpen(false);
    setErrorMessage(null);
    setLastFailedAction(null);
    setPhase('idle');
  }, [activeTargetKey, clearPreviewTimers, isPreviewMode, phase]);

  const startDevPreview = useCallback(() => {
    if (!__DEV__) return;
    clearPreviewTimers();
    setIsPreviewMode(true);
    setPreviewProgress(0);
    setErrorMessage(null);
    setLastFailedAction(null);
    setPhase('available');
    setIsDialogOpen(true);
  }, [clearPreviewTimers]);

  const startDevErrorPreview = useCallback(() => {
    if (!__DEV__) return;
    clearPreviewTimers();
    setIsPreviewMode(true);
    setPreviewProgress(0);
    setErrorMessage(
      'Unable to download the update. Please check your internet connection and try again.'
    );
    setLastFailedAction('download');
    setPhase('error');
    setIsDialogOpen(true);
  }, [clearPreviewTimers]);

  const downloadPercent = useMemo(() => {
    if (isPreviewMode) {
      return previewProgress;
    }
    if (phase === 'downloading' || updates.isDownloading) {
      return normalizeDownloadProgress(updates.downloadProgress);
    }
    return null;
  }, [isPreviewMode, phase, previewProgress, updates.downloadProgress, updates.isDownloading]);

  const rawAppVariant = Constants.expoConfig?.extra?.appVariant;
  const appVariant = typeof rawAppVariant === 'string' ? rawAppVariant : null;
  const appVersion =
    Constants.expoConfig?.version ?? Updates.runtimeVersion ?? '0.0.0';

  const value = useMemo<AppUpdateContextValue>(
    () => ({
      phase,
      isDialogOpen,
      canDismissDialog: phase !== 'downloading' && phase !== 'restarting',
      downloadPercent,
      errorMessage,
      lastFailedAction,
      isRollback: isRollbackUpdate(activeUpdateInfo) || manualRollbackFlag,
      isPreviewMode,

      isUpdatesSupported,
      isChecking: isManualChecking || updates.isChecking,
      isManualChecking,
      isStartupProcedureRunning: updates.isStartupProcedureRunning,
      hasAvailableUpdate: updates.isUpdateAvailable,
      hasPendingUpdate: updates.isUpdatePending,
      lastCheckedAt,
      lastCheckStatus,
      checkErrorMessage,
      appVersion,
      appVariant,
      channel: updates.currentlyRunning.channel ?? Updates.channel ?? null,
      runtimeVersion:
        updates.currentlyRunning.runtimeVersion ?? Updates.runtimeVersion ?? null,
      currentUpdateId:
        updates.currentlyRunning.updateId ?? Updates.updateId ?? null,
      isEmbeddedLaunch: updates.currentlyRunning.isEmbeddedLaunch,

      checkForUpdate,
      downloadUpdate,
      restartToApply,
      retryFailedAction,
      openUpdateDialog,
      dismissPrompt,
      startDevPreview,
      startDevErrorPreview,
    }),
    [
      activeUpdateInfo,
      appVariant,
      appVersion,
      checkErrorMessage,
      checkForUpdate,
      dismissPrompt,
      downloadPercent,
      downloadUpdate,
      errorMessage,
      isDialogOpen,
      isManualChecking,
      isPreviewMode,
      lastCheckStatus,
      lastCheckedAt,
      lastFailedAction,
      manualRollbackFlag,
      openUpdateDialog,
      phase,
      restartToApply,
      retryFailedAction,
      startDevErrorPreview,
      startDevPreview,
      updates.currentlyRunning.channel,
      updates.currentlyRunning.isEmbeddedLaunch,
      updates.currentlyRunning.runtimeVersion,
      updates.currentlyRunning.updateId,
      updates.isChecking,
      updates.isStartupProcedureRunning,
      updates.isUpdateAvailable,
      updates.isUpdatePending,
    ]
  );

  return (
    <AppUpdateContext.Provider value={value}>
      {children}
    </AppUpdateContext.Provider>
  );
}

export function useAppUpdate() {
  const ctx = useContext(AppUpdateContext);
  if (!ctx) {
    throw new Error('useAppUpdate must be used within an AppUpdateProvider');
  }
  return ctx;
}

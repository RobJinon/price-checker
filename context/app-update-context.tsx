import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import * as Updates from 'expo-updates';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { useAppTheme } from '@/context/theme-context';
import { useAppUpdatePreview } from '@/hooks/use-app-update-preview';
import {
  type AppUpdateCheckStatus,
  type AppUpdatePhase,
  FOREGROUND_CHECK_COOLDOWN_MS,
  formatUpdateErrorMessage,
  getUpdateTargetKey,
  isRollbackUpdate,
  normalizeDownloadProgress,
  type UpdateSizeEstimate,
} from '@/lib/app-update-helpers';
import { estimateUpdateSize } from '@/services/app-update-size';

export type { AppUpdateCheckStatus, AppUpdatePhase };

type FailedAction = 'download' | 'restart' | 'check' | null;

type DialogState = {
  open: boolean;
  phase: AppUpdatePhase;
  errorMessage: string | null;
  failedAction: FailedAction;
};

const INITIAL_DIALOG: DialogState = {
  open: false,
  phase: 'idle',
  errorMessage: null,
  failedAction: null,
};

export type AppUpdateContextValue = {
  phase: AppUpdatePhase;
  isDialogOpen: boolean;
  downloadPercent: number | null;
  errorMessage: string | null;
  isRollback: boolean;
  isPreviewMode: boolean;
  sizeEstimate: UpdateSizeEstimate | null;
  isEstimatingSize: boolean;

  isUpdatesSupported: boolean;
  isChecking: boolean;
  hasAvailableUpdate: boolean;
  hasPendingUpdate: boolean;
  lastCheckedAt: Date | null;
  lastCheckStatus: AppUpdateCheckStatus;
  checkErrorMessage: string | null;
  appVersion: string;
  appVariant: string | null;
  channel: string | null;
  currentUpdateId: string | null;
  isEmbeddedLaunch: boolean;

  checkForUpdate: (options?: { userInitiated?: boolean }) => Promise<void>;
  downloadUpdate: () => Promise<void>;
  restartToApply: () => Promise<void>;
  retryFailedAction: () => Promise<void>;
  openUpdateDialog: () => void;
  dismissPrompt: () => void;
  startDevPreview: (options?: { large?: boolean }) => void;
  startDevErrorPreview: () => void;
};

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);
const isUpdatesSupported = !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled;

export function AppUpdateProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const updates = Updates.useUpdates();
  const preview = useAppUpdatePreview();

  const [dialog, setDialog] = useState<DialogState>(INITIAL_DIALOG);
  const [dismissedTargetKey, setDismissedTargetKey] = useState<string | null>(null);
  const [manualTargetKey, setManualTargetKey] = useState<string | null>(null);
  const [manualManifest, setManualManifest] = useState<unknown>(null);
  const [manualRollbackFlag, setManualRollbackFlag] = useState(false);
  const [sizeEstimate, setSizeEstimate] = useState<UpdateSizeEstimate | null>(null);
  const [isEstimatingSize, setIsEstimatingSize] = useState(false);
  const [isManualChecking, setIsManualChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(
    () => updates.lastCheckForUpdateTimeSinceRestart ?? null
  );
  const [lastCheckStatus, setLastCheckStatus] = useState<AppUpdateCheckStatus>(() =>
    isUpdatesSupported ? 'idle' : 'unavailable'
  );
  const [checkErrorMessage, setCheckErrorMessage] = useState<string | null>(null);

  const isCheckingRef = useRef(false);
  const isDownloadingRef = useRef(false);
  const isRestartingRef = useRef(false);
  const hasRunInitialCheckRef = useRef(false);
  const lastAutoCheckAtRef = useRef<number>(
    updates.lastCheckForUpdateTimeSinceRestart?.getTime() ?? 0
  );
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const openPhase = useCallback((phase: AppUpdatePhase) => {
    setDialog({ open: true, phase, errorMessage: null, failedAction: null });
  }, []);

  const openError = useCallback((errorMessage: string, failedAction: FailedAction) => {
    setDialog({ open: true, phase: 'error', errorMessage, failedAction });
  }, []);

  const closeDialog = useCallback(() => setDialog(INITIAL_DIALOG), []);

  const activeUpdateInfo = updates.downloadedUpdate ?? updates.availableUpdate ?? null;
  const nativeTargetKey = getUpdateTargetKey(activeUpdateInfo);
  const activeTargetKey = nativeTargetKey ?? manualTargetKey;
  const shouldPromptTarget = useCallback(
    (targetKey: string | null) =>
      targetKey === null ? dismissedTargetKey === null : dismissedTargetKey !== targetKey,
    [dismissedTargetKey]
  );

  useEffect(() => {
    if (!updates.lastCheckForUpdateTimeSinceRestart) return;
    setLastCheckedAt(updates.lastCheckForUpdateTimeSinceRestart);
    lastAutoCheckAtRef.current = Math.max(
      lastAutoCheckAtRef.current,
      updates.lastCheckForUpdateTimeSinceRestart.getTime()
    );
  }, [updates.lastCheckForUpdateTimeSinceRestart]);

  // Sync native expo-updates state (handles ON_LOAD startup downloads & JS checks).
  useEffect(() => {
    if (!isUpdatesSupported || preview.isActive) return;

    if (updates.isUpdatePending) {
      setLastCheckStatus('ready');
      if (dialog.phase === 'downloading' || isDownloadingRef.current) {
        isDownloadingRef.current = false;
        openPhase('ready');
      } else if (
        dialog.phase !== 'restarting' &&
        dialog.phase !== 'ready' &&
        shouldPromptTarget(activeTargetKey)
      ) {
        openPhase('ready');
      }
      return;
    }

    if (
      updates.isUpdateAvailable &&
      !updates.isDownloading &&
      dialog.phase === 'idle' &&
      shouldPromptTarget(activeTargetKey)
    ) {
      setLastCheckStatus('available');
      openPhase('available');
    }
  }, [
    activeTargetKey,
    dialog.phase,
    openPhase,
    preview.isActive,
    shouldPromptTarget,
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
      if (isCheckingRef.current || isDownloadingRef.current || isRestartingRef.current) return;

      if (updates.isUpdatePending) {
        setLastCheckedAt(new Date());
        setLastCheckStatus('ready');
        if (userInitiated) openPhase('ready');
        return;
      }
      if (updates.isUpdateAvailable && userInitiated) {
        setLastCheckStatus('available');
        openPhase('available');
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
          setManualManifest(result.isAvailable ? (result.manifest ?? null) : null);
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
          if (targetKey && !nativeTargetKey) setManualTargetKey(targetKey);
          if (userInitiated || shouldPromptTarget(targetKey)) openPhase('available');
        } else {
          setManualRollbackFlag(false);
          setManualTargetKey(null);
          setManualManifest(null);
          setLastCheckStatus('up-to-date');
        }
      } catch (error) {
        if (userInitiated) {
          setCheckErrorMessage(
            formatUpdateErrorMessage(
              error,
              'Could not check for updates. Please check your internet connection and try again.'
            )
          );
          setLastCheckStatus('error');
        } else {
          console.warn('Background update check failed:', error);
        }
      } finally {
        isCheckingRef.current = false;
        if (userInitiated) setIsManualChecking(false);
      }
    },
    [
      activeTargetKey,
      nativeTargetKey,
      openPhase,
      shouldPromptTarget,
      updates.isUpdateAvailable,
      updates.isUpdatePending,
    ]
  );

  // Initial post-startup check if native startup did not already run one.
  useEffect(() => {
    if (!isUpdatesSupported || updates.isStartupProcedureRunning || hasRunInitialCheckRef.current) {
      return;
    }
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
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      const resumed = (prev === 'background' || prev === 'inactive') && nextState === 'active';
      if (
        !resumed ||
        !isUpdatesSupported ||
        preview.isActive ||
        updates.isStartupProcedureRunning ||
        updates.isUpdatePending ||
        isCheckingRef.current ||
        isDownloadingRef.current ||
        isRestartingRef.current ||
        Date.now() - lastAutoCheckAtRef.current < FOREGROUND_CHECK_COOLDOWN_MS
      ) {
        return;
      }
      void checkForUpdate({ userInitiated: false });
    });
    return () => subscription.remove();
  }, [checkForUpdate, preview.isActive, updates.isStartupProcedureRunning, updates.isUpdatePending]);

  const downloadUpdate = useCallback(async () => {
    if (preview.isActive) {
      preview.simulateDownload();
      return;
    }
    if (!isUpdatesSupported || isDownloadingRef.current || isRestartingRef.current) return;
    if (updates.isUpdatePending) {
      setLastCheckStatus('ready');
      openPhase('ready');
      return;
    }

    isDownloadingRef.current = true;
    openPhase('downloading');
    try {
      const result = await Updates.fetchUpdateAsync();
      if (result.isNew || result.isRollBackToEmbedded) {
        setLastCheckStatus('ready');
        openPhase('ready');
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        openError('No new update package was downloaded. Please try checking again.', 'download');
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    } catch (error) {
      openError(formatUpdateErrorMessage(error), 'download');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } finally {
      isDownloadingRef.current = false;
    }
  }, [openError, openPhase, preview, updates.isUpdatePending]);

  const restartToApply = useCallback(async () => {
    if (preview.isActive) {
      preview.simulateRestart();
      return;
    }
    if (!isUpdatesSupported || isRestartingRef.current) return;

    isRestartingRef.current = true;
    openPhase('restarting');
    try {
      await Updates.reloadAsync({
        reloadScreenOptions: {
          backgroundColor: colors.background,
          fade: true,
          spinner: { enabled: true, color: colors.primary, size: 'medium' },
        },
      });
    } catch (error) {
      isRestartingRef.current = false;
      openError(
        formatUpdateErrorMessage(
          error,
          'Could not restart the app automatically. Please close and reopen the app to apply the update.'
        ),
        'restart'
      );
    }
  }, [colors.background, colors.primary, openError, openPhase, preview]);

  const retryFailedAction = useCallback(async () => {
    if (preview.isActive) {
      preview.simulateDownload();
      return;
    }
    if (dialog.failedAction === 'restart') await restartToApply();
    else if (dialog.failedAction === 'check') await checkForUpdate({ userInitiated: true });
    else await downloadUpdate();
  }, [checkForUpdate, dialog.failedAction, downloadUpdate, preview, restartToApply]);

  const openUpdateDialog = useCallback(() => {
    if (updates.isUpdatePending) openPhase('ready');
    else if (updates.isUpdateAvailable) openPhase('available');
  }, [openPhase, updates.isUpdateAvailable, updates.isUpdatePending]);

  const dismissPrompt = useCallback(() => {
    const activePhase = preview.isActive ? preview.phase : dialog.phase;
    if (activePhase === 'downloading' || activePhase === 'restarting') return;
    if (preview.isActive) {
      preview.close();
      return;
    }
    if (activeTargetKey) setDismissedTargetKey(activeTargetKey);
    closeDialog();
  }, [activeTargetKey, closeDialog, dialog.phase, preview]);

  const isRollback = isRollbackUpdate(activeUpdateInfo) || manualRollbackFlag;
  const incomingManifest =
    updates.downloadedUpdate?.manifest ??
    updates.availableUpdate?.manifest ??
    manualManifest ??
    null;
  const currentManifest = updates.currentlyRunning.manifest ?? Updates.manifest;
  const incomingManifestRef = useRef<unknown>(incomingManifest);
  incomingManifestRef.current = incomingManifest;
  const currentManifestRef = useRef<unknown>(currentManifest);
  currentManifestRef.current = currentManifest;

  const updateUrl = Constants.expoConfig?.updates?.url ?? null;
  const channel = updates.currentlyRunning.channel ?? Updates.channel ?? null;
  const runtimeVersion =
    updates.currentlyRunning.runtimeVersion ??
    Updates.runtimeVersion ??
    Constants.expoConfig?.version ??
    null;
  const hasIncomingManifest = Boolean(incomingManifest);

  // Estimate update download bytes via authenticated HEAD/Range checks on changed assets.
  useEffect(() => {
    if (!isUpdatesSupported || preview.isActive || !hasIncomingManifest || isRollback) {
      setSizeEstimate(null);
      setIsEstimatingSize(false);
      return;
    }

    const manifestToEstimate = incomingManifestRef.current;
    if (!manifestToEstimate) {
      setSizeEstimate(null);
      setIsEstimatingSize(false);
      return;
    }

    const controller = new AbortController();
    setIsEstimatingSize(true);

    void estimateUpdateSize({
      updateId: activeTargetKey,
      updateUrl,
      channel,
      runtimeVersion,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      incomingManifest: manifestToEstimate,
      currentManifest: currentManifestRef.current,
      localAssets: Updates.localAssets,
      signal: controller.signal,
    })
      .then((estimate) => {
        if (controller.signal.aborted) return;
        setSizeEstimate(estimate);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('Failed to estimate update size:', error);
        setSizeEstimate(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsEstimatingSize(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [
    activeTargetKey,
    channel,
    hasIncomingManifest,
    isRollback,
    preview.isActive,
    runtimeVersion,
    updateUrl,
  ]);

  const phase = preview.isActive ? preview.phase : dialog.phase;
  const downloadPercent = preview.isActive
    ? preview.downloadPercent
    : dialog.phase === 'downloading' || updates.isDownloading
      ? normalizeDownloadProgress(updates.downloadProgress)
      : null;
  const rawVariant = Constants.expoConfig?.extra?.appVariant;

  const value = useMemo<AppUpdateContextValue>(
    () => ({
      phase,
      isDialogOpen: preview.isActive || dialog.open,
      downloadPercent,
      errorMessage: preview.isActive ? preview.errorMessage : dialog.errorMessage,
      isRollback,
      isPreviewMode: preview.isActive,
      sizeEstimate: preview.isActive ? preview.sizeEstimate : sizeEstimate,
      isEstimatingSize: preview.isActive ? false : isEstimatingSize,
      isUpdatesSupported,
      isChecking: isManualChecking || updates.isChecking,
      hasAvailableUpdate: updates.isUpdateAvailable,
      hasPendingUpdate: updates.isUpdatePending,
      lastCheckedAt,
      lastCheckStatus,
      checkErrorMessage,
      appVersion: Constants.expoConfig?.version ?? Updates.runtimeVersion ?? '0.0.0',
      appVariant: typeof rawVariant === 'string' ? rawVariant : null,
      channel,
      currentUpdateId: updates.currentlyRunning.updateId ?? Updates.updateId ?? null,
      isEmbeddedLaunch: updates.currentlyRunning.isEmbeddedLaunch,
      checkForUpdate,
      downloadUpdate,
      restartToApply,
      retryFailedAction,
      openUpdateDialog,
      dismissPrompt,
      startDevPreview: preview.startFlow,
      startDevErrorPreview: preview.startError,
    }),
    [
      channel,
      checkErrorMessage,
      checkForUpdate,
      dialog.errorMessage,
      dialog.open,
      dismissPrompt,
      downloadPercent,
      downloadUpdate,
      isEstimatingSize,
      isManualChecking,
      isRollback,
      lastCheckStatus,
      lastCheckedAt,
      openUpdateDialog,
      phase,
      preview.errorMessage,
      preview.isActive,
      preview.sizeEstimate,
      preview.startError,
      preview.startFlow,
      rawVariant,
      restartToApply,
      retryFailedAction,
      sizeEstimate,
      updates.currentlyRunning.isEmbeddedLaunch,
      updates.currentlyRunning.updateId,
      updates.isChecking,
      updates.isUpdateAvailable,
      updates.isUpdatePending,
    ]
  );

  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>;
}

export function useAppUpdate() {
  const ctx = useContext(AppUpdateContext);
  if (!ctx) throw new Error('useAppUpdate must be used within an AppUpdateProvider');
  return ctx;
}

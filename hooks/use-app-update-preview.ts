import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AppUpdatePhase, UpdateSizeEstimate } from '@/lib/app-update-helpers';

const PREVIEW_SMALL_SIZE: UpdateSizeEstimate = {
  totalBytes: 2516582, // ~2.4 MB
  changedFilesCount: 3,
  isPartial: false,
};

const PREVIEW_LARGE_SIZE: UpdateSizeEstimate = {
  totalBytes: 25794969, // ~24.6 MB (triggers >= 20 MB Wi-Fi recommendation)
  changedFilesCount: 14,
  isPartial: false,
};

/**
 * Dev-only simulator for the OTA update dialog states (available -> downloading
 * -> ready -> restarting, plus error preview). Completely inactive in release builds.
 */
export function useAppUpdatePreview() {
  const [isActive, setIsActive] = useState(false);
  const [phase, setPhase] = useState<AppUpdatePhase>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sizeEstimate, setSizeEstimate] = useState<UpdateSizeEstimate | null>(
    null
  );

  const timersRef = useRef<{
    interval: ReturnType<typeof setInterval> | null;
    timeout: ReturnType<typeof setTimeout> | null;
  }>({ interval: null, timeout: null });

  const clearTimers = useCallback(() => {
    if (timersRef.current.interval) {
      clearInterval(timersRef.current.interval);
      timersRef.current.interval = null;
    }
    if (timersRef.current.timeout) {
      clearTimeout(timersRef.current.timeout);
      timersRef.current.timeout = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const startFlow = useCallback(
    (options?: { large?: boolean }) => {
      if (!__DEV__) return;
      clearTimers();
      setIsActive(true);
      setPhase('available');
      setProgress(0);
      setErrorMessage(null);
      setSizeEstimate(
        options?.large ? PREVIEW_LARGE_SIZE : PREVIEW_SMALL_SIZE
      );
    },
    [clearTimers]
  );

  const startError = useCallback(() => {
    if (!__DEV__) return;
    clearTimers();
    setIsActive(true);
    setPhase('error');
    setProgress(0);
    setSizeEstimate(null);
    setErrorMessage(
      'Unable to download the update. Please check your internet connection and try again.'
    );
  }, [clearTimers]);

  const simulateDownload = useCallback(() => {
    if (!__DEV__) return;
    clearTimers();
    setPhase('downloading');
    setProgress(0);
    setErrorMessage(null);

    timersRef.current.interval = setInterval(() => {
      setProgress((current) => {
        const next = Math.min(100, current + 14);
        if (next >= 100) {
          clearTimers();
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          );
          setPhase('ready');
        }
        return next;
      });
    }, 180);
  }, [clearTimers]);

  const simulateRestart = useCallback(() => {
    if (!__DEV__) return;
    clearTimers();
    setPhase('restarting');
    setErrorMessage(null);

    timersRef.current.timeout = setTimeout(() => {
      clearTimers();
      setIsActive(false);
      setPhase('idle');
      setProgress(0);
      setSizeEstimate(null);
    }, 1200);
  }, [clearTimers]);

  const close = useCallback(() => {
    clearTimers();
    setIsActive(false);
    setPhase('idle');
    setProgress(0);
    setErrorMessage(null);
    setSizeEstimate(null);
  }, [clearTimers]);

  return {
    isActive,
    phase,
    downloadPercent: isActive && phase === 'downloading' ? progress : null,
    errorMessage,
    sizeEstimate,
    startFlow,
    startError,
    simulateDownload,
    simulateRestart,
    close,
  };
}

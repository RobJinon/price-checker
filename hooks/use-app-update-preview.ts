import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AppUpdatePhase } from '@/lib/app-update-helpers';

/**
 * Dev-only simulator for the OTA update dialog states (available -> downloading
 * -> ready -> restarting, plus error preview). Completely inactive in release builds.
 */
export function useAppUpdatePreview() {
  const [isActive, setIsActive] = useState(false);
  const [phase, setPhase] = useState<AppUpdatePhase>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const startFlow = useCallback(() => {
    if (!__DEV__) return;
    clearTimers();
    setIsActive(true);
    setPhase('available');
    setProgress(0);
    setErrorMessage(null);
  }, [clearTimers]);

  const startError = useCallback(() => {
    if (!__DEV__) return;
    clearTimers();
    setIsActive(true);
    setPhase('error');
    setProgress(0);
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
    }, 1200);
  }, [clearTimers]);

  const close = useCallback(() => {
    clearTimers();
    setIsActive(false);
    setPhase('idle');
    setProgress(0);
    setErrorMessage(null);
  }, [clearTimers]);

  return {
    isActive,
    phase,
    downloadPercent: isActive && phase === 'downloading' ? progress : null,
    errorMessage,
    startFlow,
    startError,
    simulateDownload,
    simulateRestart,
    close,
  };
}

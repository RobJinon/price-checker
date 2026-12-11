import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/context/theme-context';

type ShowAlertOptions = {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
};

type ShowConfirmOptions = {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
};

type DialogState =
  | {
      kind: 'alert';
      title: string;
      description: ReactNode;
      confirmLabel: string;
      destructive: boolean;
    }
  | {
      kind: 'confirm';
      title: string;
      description: ReactNode;
      confirmLabel: string;
      cancelLabel: string;
      destructive: boolean;
      onConfirm: () => void | Promise<void>;
    };

type AlertDialogContextValue = {
  showAlert: (options: ShowAlertOptions) => void;
  showConfirm: (options: ShowConfirmOptions) => void;
};

const AlertDialogContext = createContext<AlertDialogContextValue | null>(null);

export function AlertDialogProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const showAlert = useCallback((options: ShowAlertOptions) => {
    setDialog({
      kind: 'alert',
      title: options.title,
      description: options.description,
      confirmLabel: options.confirmLabel ?? 'OK',
      destructive: Boolean(options.destructive),
    });
  }, []);

  const showConfirm = useCallback((options: ShowConfirmOptions) => {
    setDialog({
      kind: 'confirm',
      title: options.title,
      description: options.description,
      confirmLabel: options.confirmLabel ?? 'Confirm',
      cancelLabel: options.cancelLabel ?? 'Cancel',
      destructive: Boolean(options.destructive),
      onConfirm: options.onConfirm,
    });
  }, []);

  const handleClose = () => {
    if (isConfirming) return;
    setDialog(null);
  };

  const handleConfirm = async () => {
    if (!dialog) return;
    if (dialog.kind === 'alert') {
      setDialog(null);
      return;
    }

    setIsConfirming(true);
    try {
      await dialog.onConfirm();
      setDialog(null);
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <AlertDialogContext.Provider value={{ showAlert, showConfirm }}>
      {children}

      {dialog && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) handleClose();
          }}
        >
          <AlertDialogContent className="w-[90vw] max-w-sm">
            <AlertDialogHeader>
              <AlertDialogTitle className={dialog.destructive ? 'text-destructive' : undefined}>
                {dialog.title}
              </AlertDialogTitle>
              <AlertDialogDescription>{dialog.description}</AlertDialogDescription>
            </AlertDialogHeader>

            <AlertDialogFooter className="flex-row gap-2.5">
              {dialog.kind === 'confirm' && (
                <AlertDialogCancel
                  disabled={isConfirming}
                  onPress={handleClose}
                  className="flex-1"
                >
                  <Text className="text-center">
                    {dialog.cancelLabel}
                  </Text>
                </AlertDialogCancel>
              )}

              <AlertDialogAction
                disabled={isConfirming}
                onPress={() => void handleConfirm()}
                className={
                  dialog.destructive
                    ? 'flex-1 bg-destructive active:bg-destructive/90'
                    : 'flex-1'
                }
              >
                {isConfirming ? (
                  <ActivityIndicator
                    size="small"
                    color={dialog.destructive ? '#ffffff' : colors.primaryForeground}
                  />
                ) : (
                  <Text className={dialog.destructive ? 'font-semibold text-white text-center' : undefined}>
                    {dialog.confirmLabel}
                  </Text>
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </AlertDialogContext.Provider>
  );
}

export function useAlertDialog() {
  const context = useContext(AlertDialogContext);
  if (!context) {
    throw new Error('useAlertDialog must be used within an AlertDialogProvider');
  }
  return context;
}

import {
  AlertCircle,
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Wifi,
} from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Progress } from '@/components/ui/progress';
import { Text } from '@/components/ui/text';
import { useAppUpdate } from '@/context/app-update-context';
import { useAuth } from '@/context/auth-context';
import { useCart } from '@/context/cart-context';
import { useAppTheme } from '@/context/theme-context';
import {
  formatChangedFilesLabel,
  formatUpdateBytes,
  isLargeUpdateSize,
} from '@/lib/app-update-helpers';

export function AppUpdateDialog() {
  const { colors } = useAppTheme();
  const { authPrompt, isSigningIn } = useAuth();
  const { totalItemsCount } = useCart();
  const {
    phase,
    isDialogOpen,
    downloadPercent,
    errorMessage,
    isRollback,
    isPreviewMode,
    sizeEstimate,
    isEstimatingSize,
    downloadUpdate,
    restartToApply,
    retryFailedAction,
    dismissPrompt,
  } = useAppUpdate();

  const isBlockedByAuth = !isPreviewMode && (authPrompt.open || isSigningIn);
  const open = isDialogOpen && phase !== 'idle' && !isBlockedByAuth;

  if (!open) return null;

  const canDismiss = phase !== 'downloading' && phase !== 'restarting';
  const showFooter = phase === 'available' || phase === 'ready' || phase === 'error';
  const formattedSize = sizeEstimate ? formatUpdateBytes(sizeEstimate.totalBytes) : null;
  const isLargeUpdate = isLargeUpdateSize(sizeEstimate?.totalBytes);

  const title =
    phase === 'downloading'
      ? 'Downloading Update...'
      : phase === 'ready'
        ? 'Update Ready'
        : phase === 'restarting'
          ? 'Restarting App...'
          : phase === 'error'
            ? 'Update Failed'
            : isRollback
              ? 'Update Rollback Available'
              : 'Update Available';

  const description =
    phase === 'downloading'
      ? 'Please keep the app open until the download completes.'
      : phase === 'ready'
        ? 'The update has finished downloading. Restart the app now to apply the latest changes.'
        : phase === 'restarting'
          ? 'Applying your update. The app will reopen automatically in a moment.'
          : phase === 'error'
            ? (errorMessage ?? 'Unable to complete the update right now. Please try again.')
            : isRollback
              ? 'A rollback update is available to restore a previous stable version of the app.'
              : 'A new version of Price Checker is available with the latest improvements and fixes.';

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && canDismiss) {
          dismissPrompt();
        }
      }}
    >
      <AlertDialogContent className="w-[90vw] max-w-sm">
        <AlertDialogHeader className="items-center gap-3">
          <View
            className={`h-12 w-12 items-center justify-center rounded-full ${
              phase === 'error'
                ? 'bg-destructive/15'
                : phase === 'ready'
                  ? 'bg-emerald-500/15'
                  : 'bg-primary/15'
            }`}
          >
            {phase === 'error' ? (
              <AlertCircle size={22} color="#ef4444" />
            ) : phase === 'ready' ? (
              <CheckCircle2 size={22} color="#10b981" />
            ) : phase === 'restarting' ? (
              <ActivityIndicator size="small" color={colors.brandText} />
            ) : isRollback ? (
              <RotateCcw size={22} color={colors.brandText} />
            ) : (
              <Download size={22} color={colors.brandText} />
            )}
          </View>

          {isPreviewMode && (
            <Badge variant="secondary">
              <Text>Dev Preview</Text>
            </Badge>
          )}

          <AlertDialogTitle className="text-center">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-center leading-5">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {phase === 'available' && !isRollback && (
          isEstimatingSize && !sizeEstimate ? (
            <View className="flex-row items-center justify-center gap-2 rounded-lg border border-border bg-secondary px-3 py-2.5">
              <ActivityIndicator size="small" color={colors.brandText} />
              <Text className="text-xs text-muted-foreground">
                Calculating download size...
              </Text>
            </View>
          ) : sizeEstimate && formattedSize ? (
            <View className="gap-1.5 rounded-lg border border-border bg-secondary px-3 py-2.5">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-1.5">
                  <HardDrive size={14} color={colors.brandText} />
                  <Text className="text-xs text-muted-foreground">
                    Estimated download
                  </Text>
                </View>
                <Text className="text-xs font-semibold text-foreground">
                  ~{formattedSize}
                </Text>
              </View>

              {isLargeUpdate ? (
                <View className="flex-row items-center gap-1.5 border-t border-border pt-1.5">
                  <Wifi size={13} color="#f59e0b" />
                  <Text className="flex-1 text-xs leading-4 text-amber-500">
                    Larger update — Wi-Fi recommended on mobile data
                  </Text>
                </View>
              ) : (
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="text-xs text-muted-foreground">
                    {formatChangedFilesLabel(sizeEstimate.changedFilesCount)}
                  </Text>
                  <Text className="text-xs text-brand-text">
                    Mobile data friendly
                  </Text>
                </View>
              )}
            </View>
          ) : null
        )}

        {phase === 'downloading' && (
          <View className="gap-2 pt-1">
            <View className="flex-row items-center justify-between">
              <Text className="text-xs text-muted-foreground">
                {sizeEstimate && formattedSize && downloadPercent !== null && downloadPercent > 0
                  ? `${formatUpdateBytes(Math.round(sizeEstimate.totalBytes * (downloadPercent / 100)))} / ~${formattedSize}`
                  : downloadPercent !== null && downloadPercent > 0
                    ? 'Downloading package...'
                    : 'Preparing download...'}
              </Text>
              <Text className="text-xs font-medium text-foreground">
                {downloadPercent !== null ? `${downloadPercent}%` : '...'}
              </Text>
            </View>
            <Progress
              value={downloadPercent ?? 0}
              indicatorClassName="bg-primary"
              className="h-2.5"
            />
          </View>
        )}

        {phase === 'ready' && !isRollback && sizeEstimate && formattedSize && (
          <View className="flex-row items-center gap-1.5 self-center rounded-full bg-secondary px-2.5 py-1">
            <HardDrive size={12} color={colors.brandText} />
            <Text className="text-xs text-muted-foreground">
              Downloaded (~{formattedSize})
            </Text>
          </View>
        )}

        {phase === 'ready' && totalItemsCount > 0 && (
          <View className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <Text className="text-center text-xs leading-4 text-amber-500">
              Restarting will clear {totalItemsCount}{' '}
              {totalItemsCount === 1 ? 'item' : 'items'} currently in your cart.
            </Text>
          </View>
        )}

        {showFooter && (
          <AlertDialogFooter className="mt-2 flex-col gap-2">
            {phase === 'available' && (
              <>
                <Button
                  onPress={() => void downloadUpdate()}
                  className="w-full flex-row items-center justify-center gap-2"
                >
                  <Icon as={Download} size={16} />
                  <Text>Update Now</Text>
                </Button>
                <Button
                  variant="ghost"
                  onPress={dismissPrompt}
                  className="w-full"
                >
                  <Text className="text-muted-foreground">Later</Text>
                </Button>
              </>
            )}

            {phase === 'ready' && (
              <>
                <Button
                  onPress={() => void restartToApply()}
                  className="w-full flex-row items-center justify-center gap-2"
                >
                  <Icon as={RefreshCw} size={16} />
                  <Text>Restart Now</Text>
                </Button>
                <Button
                  variant="ghost"
                  onPress={dismissPrompt}
                  className="w-full"
                >
                  <Text className="text-muted-foreground">Later</Text>
                </Button>
              </>
            )}

            {phase === 'error' && (
              <>
                <Button
                  onPress={() => void retryFailedAction()}
                  className="w-full flex-row items-center justify-center gap-2"
                >
                  <Icon as={RefreshCw} size={16} />
                  <Text>Try Again</Text>
                </Button>
                <Button
                  variant="ghost"
                  onPress={dismissPrompt}
                  className="w-full"
                >
                  <Text className="text-muted-foreground">Close</Text>
                </Button>
              </>
            )}
          </AlertDialogFooter>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

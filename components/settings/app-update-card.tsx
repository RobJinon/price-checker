import {
  CheckCircle2,
  Download,
  FlaskConical,
  RefreshCw,
  Sparkles,
} from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAppUpdate } from '@/context/app-update-context';
import { useAppTheme } from '@/context/theme-context';
import {
  formatAppVariantLabel,
  formatShortUpdateId,
  formatUpdateBytes,
  isLargeUpdateSize,
} from '@/lib/app-update-helpers';

export function AppUpdateCard() {
  const { colors } = useAppTheme();
  const {
    isUpdatesSupported,
    isChecking,
    hasAvailableUpdate,
    hasPendingUpdate,
    sizeEstimate,
    lastCheckedAt,
    lastCheckStatus,
    checkErrorMessage,
    appVersion,
    appVariant,
    channel,
    currentUpdateId,
    isEmbeddedLaunch,
    checkForUpdate,
    openUpdateDialog,
    startDevPreview,
    startDevErrorPreview,
  } = useAppUpdate();

  const metadataLabel = `v${appVersion} • ${formatAppVariantLabel(appVariant, channel)} • ${formatShortUpdateId(currentUpdateId, isEmbeddedLaunch)}`;
  const formattedSize = sizeEstimate ? formatUpdateBytes(sizeEstimate.totalBytes) : null;
  const isLargeUpdate = isLargeUpdateSize(sizeEstimate?.totalBytes);

  const statusHelper = hasPendingUpdate
    ? 'An update is downloaded and ready to install.'
    : hasAvailableUpdate
      ? isLargeUpdate
        ? 'Larger update available — Wi-Fi recommended.'
        : 'A new update is available to download.'
      : !isUpdatesSupported
        ? 'OTA updates are disabled in development builds.'
        : lastCheckStatus === 'up-to-date' && lastCheckedAt
          ? `Up to date • Checked at ${lastCheckedAt.toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            })}`
          : null;

  return (
    <View className="gap-3 rounded-xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-3">
        <View
          className={`h-10 w-10 items-center justify-center rounded-full ${
            hasPendingUpdate ? 'bg-emerald-500/15' : 'bg-primary/15'
          }`}
        >
          {hasPendingUpdate ? (
            <CheckCircle2 size={18} color="#10b981" />
          ) : hasAvailableUpdate ? (
            <Download size={18} color={colors.brandText} />
          ) : (
            <RefreshCw size={18} color={colors.brandText} />
          )}
        </View>

        <View className="flex-1 gap-0.5 pr-2">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-sm font-semibold text-card-foreground">
              App Updates
            </Text>

            {hasPendingUpdate ? (
              <Badge className="border-transparent bg-emerald-500/15">
                <Text className="text-emerald-600 dark:text-emerald-400">
                  Ready
                </Text>
              </Badge>
            ) : hasAvailableUpdate ? (
              <Badge className="border-transparent bg-primary/15">
                <Text className="text-brand-text">
                  {formattedSize ? `Available • ~${formattedSize}` : 'Available'}
                </Text>
              </Badge>
            ) : !isUpdatesSupported ? (
              <Badge variant="secondary">
                <Text>Dev Mode</Text>
              </Badge>
            ) : lastCheckStatus === 'up-to-date' ? (
              <Badge variant="secondary">
                <Text>Up to Date</Text>
              </Badge>
            ) : null}
          </View>

          <Text className="text-xs leading-4 text-muted-foreground">
            {metadataLabel}
          </Text>

          {Boolean(statusHelper) && (
            <Text
              className={`text-xs leading-4 ${
                hasAvailableUpdate && isLargeUpdate
                  ? 'text-amber-500'
                  : 'text-muted-foreground'
              }`}
            >
              {statusHelper}
            </Text>
          )}
        </View>
      </View>

      {lastCheckStatus === 'error' && Boolean(checkErrorMessage) && (
        <View className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
          <Text className="text-xs leading-4 text-amber-500">
            {checkErrorMessage}
          </Text>
        </View>
      )}

      {hasPendingUpdate ? (
        <Button
          size="sm"
          onPress={openUpdateDialog}
          className="w-full flex-row items-center justify-center gap-2"
        >
          <Icon as={RefreshCw} size={14} />
          <Text className="text-xs">Restart to Apply Update</Text>
        </Button>
      ) : hasAvailableUpdate ? (
        <Button
          size="sm"
          onPress={openUpdateDialog}
          className="w-full flex-row items-center justify-center gap-2"
        >
          <Icon as={Download} size={14} />
          <Text className="text-xs">View Available Update</Text>
        </Button>
      ) : isUpdatesSupported ? (
        <Button
          size="sm"
          variant="outline"
          disabled={isChecking}
          onPress={() => void checkForUpdate({ userInitiated: true })}
          className="w-full flex-row items-center justify-center gap-2"
        >
          {isChecking ? (
            <ActivityIndicator size="small" color={colors.brandText} />
          ) : (
            <Icon as={RefreshCw} size={14} />
          )}
          <Text className="text-xs">
            {isChecking ? 'Checking for Updates...' : 'Check for Updates'}
          </Text>
        </Button>
      ) : null}

      {__DEV__ && (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <Button
              size="sm"
              variant="outline"
              onPress={() => startDevPreview()}
              className="flex-1 flex-row items-center justify-center gap-1.5"
            >
              <Icon as={Sparkles} size={13} />
              <Text className="text-xs">Preview Flow</Text>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onPress={() => startDevPreview({ large: true })}
              className="flex-1 flex-row items-center justify-center gap-1.5"
            >
              <Icon as={Download} size={13} />
              <Text className="text-xs">Preview 20MB+</Text>
            </Button>
          </View>
          <Button
            size="sm"
            variant="outline"
            onPress={startDevErrorPreview}
            className="w-full flex-row items-center justify-center gap-1.5"
          >
            <Icon as={FlaskConical} size={13} />
            <Text className="text-xs">Preview Error</Text>
          </Button>
        </View>
      )}
    </View>
  );
}

import type { UpdateSizeEstimate } from '@/lib/app-update-helpers';

const MANIFEST_TIMEOUT_MS = 6000;
const PROBE_TIMEOUT_MS = 5000;
const MAX_CONCURRENT_PROBES = 6;
const MAX_ASSETS_TO_PROBE = 30;

type ManifestAssetDescriptor = {
  url: string;
  key?: string;
  hash?: string;
};

type AssetRequestHeadersMap = Record<string, Record<string, string>>;

// Only cache positive byte estimates so transient network failures can retry cleanly.
const sizeEstimateCache = new Map<string, UpdateSizeEstimate>();

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (value.startsWith('https://') || value.startsWith('http://'))
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function parseAssetDescriptor(value: unknown): ManifestAssetDescriptor | null {
  const record = asRecord(value);
  if (!record || !isHttpUrl(record.url)) return null;
  return {
    url: record.url,
    key: typeof record.key === 'string' ? record.key : undefined,
    hash: typeof record.hash === 'string' ? record.hash : undefined,
  };
}

function extractManifestAssets(manifest: unknown): {
  launchAsset: ManifestAssetDescriptor | null;
  assets: ManifestAssetDescriptor[];
} {
  const record = asRecord(manifest);
  if (!record) return { launchAsset: null, assets: [] };

  const launchAsset = parseAssetDescriptor(record.launchAsset);
  const rawAssets = Array.isArray(record.assets) ? record.assets : [];
  const assets: ManifestAssetDescriptor[] = [];

  for (const item of rawAssets) {
    const parsed = parseAssetDescriptor(item);
    if (parsed) assets.push(parsed);
  }

  return { launchAsset, assets };
}

function collectExistingAssetIds(
  currentManifest: unknown,
  localAssets?: Record<string, string>
): Set<string> {
  const ids = new Set<string>();
  const { launchAsset, assets } = extractManifestAssets(currentManifest);

  if (launchAsset?.key) ids.add(launchAsset.key);
  if (launchAsset?.hash) ids.add(launchAsset.hash);

  for (const asset of assets) {
    if (asset.key) ids.add(asset.key);
    if (asset.hash) ids.add(asset.hash);
  }

  if (localAssets) {
    for (const key of Object.keys(localAssets)) {
      ids.add(key);
    }
  }

  return ids;
}

function getChangedAssets(
  incomingManifest: unknown,
  currentManifest: unknown,
  localAssets?: Record<string, string>
): ManifestAssetDescriptor[] {
  const incoming = extractManifestAssets(incomingManifest);
  const current = extractManifestAssets(currentManifest);
  const existingIds = collectExistingAssetIds(currentManifest, localAssets);

  const seenUrls = new Set<string>();
  const changed: ManifestAssetDescriptor[] = [];

  const addIfNew = (asset: ManifestAssetDescriptor) => {
    if (!seenUrls.has(asset.url)) {
      seenUrls.add(asset.url);
      changed.push(asset);
    }
  };

  if (incoming.launchAsset) {
    const sameLaunchKey =
      Boolean(incoming.launchAsset.key) &&
      incoming.launchAsset.key === current.launchAsset?.key;
    const sameLaunchHash =
      Boolean(incoming.launchAsset.hash) &&
      incoming.launchAsset.hash === current.launchAsset?.hash;
    if (!sameLaunchKey && !sameLaunchHash) {
      addIfNew(incoming.launchAsset);
    }
  }

  for (const asset of incoming.assets) {
    const hasKey = Boolean(asset.key && existingIds.has(asset.key));
    const hasHash = Boolean(asset.hash && existingIds.has(asset.hash));
    if (!hasKey && !hasHash) {
      addIfNew(asset);
    }
  }

  return changed;
}

function createScopedAbort(timeoutMs: number, outerSignal?: AbortSignal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  outerSignal?.addEventListener('abort', onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeout);
      outerSignal?.removeEventListener('abort', onAbort);
    },
  };
}

function parseMultipartAssetRequestHeaders(
  contentType: string,
  bodyText: string
): AssetRequestHeadersMap {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
  if (!boundary) return {};

  const parts = bodyText.split(`--${boundary}`);
  for (const rawPart of parts) {
    const trimmed = rawPart.trim();
    if (!trimmed || trimmed === '--') continue;

    const separatorIndex = rawPart.includes('\r\n\r\n')
      ? rawPart.indexOf('\r\n\r\n')
      : rawPart.indexOf('\n\n');
    if (separatorIndex === -1) continue;

    const separatorLength = rawPart.includes('\r\n\r\n') ? 4 : 2;
    const headerBlock = rawPart.slice(0, separatorIndex);
    const partBody = rawPart.slice(separatorIndex + separatorLength).trim();

    const dispositionLine = headerBlock
      .split(/\r?\n/)
      .find((line) => line.toLowerCase().startsWith('content-disposition:'));
    if (!dispositionLine) continue;

    const nameMatch = /\bname=(?:"([^"]+)"|([^;\s]+))/i.exec(dispositionLine);
    const partName = nameMatch?.[1] ?? nameMatch?.[2];
    if (partName !== 'extensions') continue;

    try {
      const parsed = asRecord(JSON.parse(partBody));
      const rawHeadersMap = asRecord(parsed?.assetRequestHeaders);
      if (!rawHeadersMap) return {};

      const result: AssetRequestHeadersMap = {};
      for (const [assetKey, headerEntry] of Object.entries(rawHeadersMap)) {
        const entryRecord = asRecord(headerEntry);
        if (!entryRecord) continue;

        const cleanHeaders: Record<string, string> = {};
        for (const [headerName, headerValue] of Object.entries(entryRecord)) {
          if (typeof headerValue === 'string') {
            cleanHeaders[headerName] = headerValue;
          }
        }
        if (Object.keys(cleanHeaders).length > 0) {
          result[assetKey] = cleanHeaders;
        }
      }
      return result;
    } catch {
      return {};
    }
  }

  return {};
}

async function fetchAssetRequestHeaders({
  updateUrl,
  channel,
  runtimeVersion,
  platform,
  signal,
}: {
  updateUrl?: string | null;
  channel?: string | null;
  runtimeVersion?: string | null;
  platform: 'android' | 'ios';
  signal?: AbortSignal;
}): Promise<AssetRequestHeadersMap> {
  if (!isHttpUrl(updateUrl) || !channel || !runtimeVersion || signal?.aborted) {
    return {};
  }

  const scoped = createScopedAbort(MANIFEST_TIMEOUT_MS, signal);
  try {
    const response = await fetch(updateUrl, {
      method: 'GET',
      headers: {
        Accept: 'multipart/mixed, application/expo+json, application/json',
        'Expo-Platform': platform,
        'Expo-Protocol-Version': '1',
        'Expo-API-Version': '1',
        'Expo-Updates-Environment': 'BARE',
        'Expo-Runtime-Version': runtimeVersion,
        'expo-channel-name': channel,
      },
      signal: scoped.signal,
    });

    if (!response.ok) return {};
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('multipart/')) {
      return {};
    }

    const bodyText = await response.text();
    return parseMultipartAssetRequestHeaders(contentType, bodyText);
  } catch (error) {
    if (signal?.aborted) throw error;
    return {};
  } finally {
    scoped.cleanup();
  }
}

function parsePositiveIntHeader(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseContentRangeTotal(raw: string | null): number | null {
  if (!raw) return null;
  const match = /\/(\d+)\s*$/.exec(raw);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function fetchAssetContentLength({
  asset,
  assetHeaders,
  channel,
  runtimeVersion,
  platform,
  signal,
}: {
  asset: ManifestAssetDescriptor;
  assetHeaders?: Record<string, string>;
  channel?: string | null;
  runtimeVersion?: string | null;
  platform: 'android' | 'ios';
  signal?: AbortSignal;
}): Promise<number | null> {
  if (signal?.aborted) return null;

  const baseHeaders: Record<string, string> = {
    'Accept-Encoding': 'identity',
    'Expo-Platform': platform,
    'Expo-Protocol-Version': '1',
    'Expo-API-Version': '1',
    'Expo-Updates-Environment': 'BARE',
    ...(runtimeVersion ? { 'Expo-Runtime-Version': runtimeVersion } : {}),
    ...(channel ? { 'expo-channel-name': channel } : {}),
    ...(assetHeaders ?? {}),
  };

  // Attempt 1: lightweight HEAD request
  const headAbort = createScopedAbort(PROBE_TIMEOUT_MS, signal);
  try {
    const headResponse = await fetch(asset.url, {
      method: 'HEAD',
      headers: baseHeaders,
      signal: headAbort.signal,
    });
    if (headResponse.ok) {
      const headLength = parsePositiveIntHeader(
        headResponse.headers.get('content-length')
      );
      if (headLength !== null) {
        return headLength;
      }
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  } finally {
    headAbort.cleanup();
  }

  if (signal?.aborted) return null;

  // Attempt 2: 1-byte Range GET fallback (parses total size strictly on HTTP 206)
  const rangeAbort = createScopedAbort(PROBE_TIMEOUT_MS, signal);
  try {
    const rangeResponse = await fetch(asset.url, {
      method: 'GET',
      headers: {
        ...baseHeaders,
        Range: 'bytes=0-0',
      },
      signal: rangeAbort.signal,
    });

    if (rangeResponse.status === 206) {
      return parseContentRangeTotal(
        rangeResponse.headers.get('content-range')
      );
    }
    return null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  } finally {
    rangeAbort.cleanup();
  }
}

/**
 * Estimates OTA update download size via authenticated HEAD (and 1-byte Range
 * fallback) requests against changed bundle/asset URLs only, cached per updateId.
 */
export async function estimateUpdateSize({
  updateId,
  updateUrl,
  channel,
  runtimeVersion,
  platform,
  incomingManifest,
  currentManifest,
  localAssets,
  signal,
}: {
  updateId?: string | null;
  updateUrl?: string | null;
  channel?: string | null;
  runtimeVersion?: string | null;
  platform: 'android' | 'ios';
  incomingManifest: unknown;
  currentManifest?: unknown;
  localAssets?: Record<string, string>;
  signal?: AbortSignal;
}): Promise<UpdateSizeEstimate | null> {
  if (updateId && sizeEstimateCache.has(updateId)) {
    return sizeEstimateCache.get(updateId) ?? null;
  }

  const changedAssets = getChangedAssets(
    incomingManifest,
    currentManifest,
    localAssets
  );
  if (changedAssets.length === 0) {
    return null;
  }

  const assetRequestHeaders = await fetchAssetRequestHeaders({
    updateUrl,
    channel,
    runtimeVersion,
    platform,
    signal,
  });
  if (signal?.aborted) return null;

  const assetsToProbe = changedAssets.slice(0, MAX_ASSETS_TO_PROBE);
  let isPartial = changedAssets.length > MAX_ASSETS_TO_PROBE;
  let totalBytes = 0;

  for (let i = 0; i < assetsToProbe.length; i += MAX_CONCURRENT_PROBES) {
    if (signal?.aborted) return null;
    const batch = assetsToProbe.slice(i, i + MAX_CONCURRENT_PROBES);
    const lengths = await Promise.all(
      batch.map((asset) =>
        fetchAssetContentLength({
          asset,
          assetHeaders: asset.key ? assetRequestHeaders[asset.key] : undefined,
          channel,
          runtimeVersion,
          platform,
          signal,
        })
      )
    );
    if (signal?.aborted) return null;

    for (const length of lengths) {
      if (length === null) {
        isPartial = true;
      } else {
        totalBytes += length;
      }
    }
  }

  if (totalBytes <= 0) {
    return null;
  }

  const estimate: UpdateSizeEstimate = {
    totalBytes,
    changedFilesCount: changedAssets.length,
    isPartial,
  };

  if (updateId) {
    sizeEstimateCache.set(updateId, estimate);
  }

  return estimate;
}

import type { UpdateSizeEstimate } from '@/lib/app-update-helpers';

const HEAD_TIMEOUT_MS = 5000;
const MAX_CONCURRENT_HEADS = 6;
const MAX_ASSETS_TO_PROBE = 30;

type ManifestAssetDescriptor = {
  url: string;
  key?: string;
  hash?: string;
};

const sizeEstimateCache = new Map<string, UpdateSizeEstimate | null>();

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

function getChangedAssetUrls(
  incomingManifest: unknown,
  currentManifest: unknown,
  localAssets?: Record<string, string>
): string[] {
  const incoming = extractManifestAssets(incomingManifest);
  const current = extractManifestAssets(currentManifest);
  const existingIds = collectExistingAssetIds(currentManifest, localAssets);

  const seenUrls = new Set<string>();
  const urls: string[] = [];

  const addIfNew = (url: string) => {
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      urls.push(url);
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
      addIfNew(incoming.launchAsset.url);
    }
  }

  for (const asset of incoming.assets) {
    const hasKey = Boolean(asset.key && existingIds.has(asset.key));
    const hasHash = Boolean(asset.hash && existingIds.has(asset.hash));
    if (!hasKey && !hasHash) {
      addIfNew(asset.url);
    }
  }

  return urls;
}

async function fetchAssetContentLength(
  url: string,
  signal?: AbortSignal
): Promise<number | null> {
  if (signal?.aborted) return null;

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), HEAD_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const rawLength = response.headers.get('content-length');
    if (!rawLength) return null;
    const parsed = Number.parseInt(rawLength, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Estimates OTA update download size via lightweight HTTP HEAD requests against
 * changed bundle/asset URLs only, cached per updateId in memory.
 */
export async function estimateUpdateSize({
  updateId,
  incomingManifest,
  currentManifest,
  localAssets,
  signal,
}: {
  updateId?: string | null;
  incomingManifest: unknown;
  currentManifest?: unknown;
  localAssets?: Record<string, string>;
  signal?: AbortSignal;
}): Promise<UpdateSizeEstimate | null> {
  if (updateId && sizeEstimateCache.has(updateId)) {
    return sizeEstimateCache.get(updateId) ?? null;
  }

  const changedUrls = getChangedAssetUrls(
    incomingManifest,
    currentManifest,
    localAssets
  );
  if (changedUrls.length === 0) {
    return null;
  }

  const urlsToProbe = changedUrls.slice(0, MAX_ASSETS_TO_PROBE);
  let isPartial = changedUrls.length > MAX_ASSETS_TO_PROBE;
  let totalBytes = 0;

  for (let i = 0; i < urlsToProbe.length; i += MAX_CONCURRENT_HEADS) {
    if (signal?.aborted) return null;
    const batch = urlsToProbe.slice(i, i + MAX_CONCURRENT_HEADS);
    const lengths = await Promise.all(
      batch.map((url) => fetchAssetContentLength(url, signal))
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
    if (updateId) sizeEstimateCache.set(updateId, null);
    return null;
  }

  const estimate: UpdateSizeEstimate = {
    totalBytes,
    changedFilesCount: changedUrls.length,
    isPartial,
  };

  if (updateId) {
    sizeEstimateCache.set(updateId, estimate);
  }

  return estimate;
}

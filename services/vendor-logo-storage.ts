import { PickedVendorLogo } from '@/hooks/use-vendor-logo-picker';
import {
  decodeBase64ToArrayBuffer,
  extractVendorLogoStoragePath,
  VENDOR_LOGOS_BUCKET,
} from '@/lib/vendor-helpers';
import { supabase } from '@/utils/supabase';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export async function uploadVendorLogo(
  vendorId: string,
  logo: PickedVendorLogo
): Promise<string> {
  const arrayBuffer = decodeBase64ToArrayBuffer(logo.base64);

  if (arrayBuffer.byteLength === 0) {
    throw new Error('Selected image is empty. Please try another picture.');
  }

  if (arrayBuffer.byteLength > MAX_LOGO_BYTES) {
    throw new Error('Image is too large (max 2 MB). Please choose a smaller image.');
  }

  const safeVendorId = vendorId.replace(/[^a-zA-Z0-9_-]/g, '_') || 'vendor';
  const objectPath = `${safeVendorId}/${Date.now()}.${logo.extension}`;

  const { error } = await supabase.storage
    .from(VENDOR_LOGOS_BUCKET)
    .upload(objectPath, arrayBuffer, {
      contentType: logo.contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) {
    throw error;
  }

  const { data } = supabase.storage
    .from(VENDOR_LOGOS_BUCKET)
    .getPublicUrl(objectPath);

  return data.publicUrl;
}

export async function deleteVendorLogoByUrl(
  logoUrl?: string | null
): Promise<void> {
  const storagePath = extractVendorLogoStoragePath(logoUrl);
  if (!storagePath) return;

  try {
    const { error } = await supabase.storage
      .from(VENDOR_LOGOS_BUCKET)
      .remove([storagePath]);

    if (error) {
      console.warn('Failed to delete old vendor logo from storage:', error);
    }
  } catch (error) {
    console.warn('Failed to delete old vendor logo from storage:', error);
  }
}

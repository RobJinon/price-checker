import {
  ImageManipulator,
  ImageManipulatorContext,
  ImageRef,
  SaveFormat,
} from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';

import { useAlertDialog } from '@/context/alert-dialog-context';

export type PickedVendorLogo = {
  uri: string;
  base64: string;
  contentType: 'image/png' | 'image/jpeg';
  extension: 'png' | 'jpg';
  width: number;
  height: number;
  source: 'gallery' | 'camera';
};

const MAX_LOGO_DIMENSION = 512;

function detectTransparentFormat(
  asset: ImagePicker.ImagePickerAsset,
  source: 'gallery' | 'camera'
): boolean {
  if (source !== 'gallery') return false;
  return (
    asset.mimeType === 'image/png' ||
    asset.mimeType === 'image/webp' ||
    /\.(png|webp)(\?.*)?$/i.test(asset.fileName ?? asset.uri)
  );
}

async function processPickedAsset(
  asset: ImagePicker.ImagePickerAsset,
  source: 'gallery' | 'camera'
): Promise<PickedVendorLogo> {
  const isTransparentFormat = detectTransparentFormat(asset, source);
  let context: ImageManipulatorContext | null = null;
  let initialRef: ImageRef | null = null;
  let resizeContext: ImageManipulatorContext | null = null;
  let rendered: ImageRef | null = null;

  try {
    context = ImageManipulator.manipulate(asset.uri);

    if (asset.width > 0 && asset.height > 0) {
      if (asset.width > MAX_LOGO_DIMENSION || asset.height > MAX_LOGO_DIMENSION) {
        context.resize(
          asset.width >= asset.height
            ? { width: MAX_LOGO_DIMENSION }
            : { height: MAX_LOGO_DIMENSION }
        );
      }
      rendered = await context.renderAsync();
    } else {
      initialRef = await context.renderAsync();
      if (
        initialRef.width > MAX_LOGO_DIMENSION ||
        initialRef.height > MAX_LOGO_DIMENSION
      ) {
        resizeContext = ImageManipulator.manipulate(initialRef);
        resizeContext.resize(
          initialRef.width >= initialRef.height
            ? { width: MAX_LOGO_DIMENSION }
            : { height: MAX_LOGO_DIMENSION }
        );
        rendered = await resizeContext.renderAsync();
      } else {
        rendered = initialRef;
        initialRef = null;
      }
    }

    const result = await rendered.saveAsync({
      format: isTransparentFormat ? SaveFormat.PNG : SaveFormat.JPEG,
      compress: isTransparentFormat ? 1 : 0.82,
      base64: true,
    });

    if (!result.base64) {
      throw new Error('Could not read image data. Please try another image.');
    }

    return {
      uri: result.uri,
      base64: result.base64,
      contentType: isTransparentFormat ? 'image/png' : 'image/jpeg',
      extension: isTransparentFormat ? 'png' : 'jpg',
      width: result.width,
      height: result.height,
      source,
    };
  } finally {
    rendered?.release?.();
    resizeContext?.release?.();
    initialRef?.release?.();
    context?.release?.();
  }
}

export function useVendorLogoPicker() {
  const { showAlert } = useAlertDialog();
  const [isProcessing, setIsProcessing] = useState(false);

  const pickFromGallery = useCallback(async (): Promise<PickedVendorLogo | null> => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showAlert({
        title: 'Photos Permission Required',
        description:
          'Please allow access to your photo library to choose a store logo or picture.',
      });
      return null;
    }

    const pickerResult = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
    });

    if (pickerResult.canceled || !pickerResult.assets?.[0]) {
      return null;
    }

    setIsProcessing(true);
    try {
      return await processPickedAsset(pickerResult.assets[0], 'gallery');
    } catch (error) {
      console.warn('Failed to process gallery vendor logo:', error);
      showAlert({
        title: 'Image Error',
        description:
          error instanceof Error
            ? error.message
            : 'Could not process the selected image. Please try another one.',
        destructive: true,
      });
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [showAlert]);

  const captureFromCamera = useCallback(async (): Promise<PickedVendorLogo | null> => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      showAlert({
        title: 'Camera Permission Required',
        description:
          'Please allow camera access to take a picture of this store.',
      });
      return null;
    }

    const pickerResult = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.9,
    });

    if (pickerResult.canceled || !pickerResult.assets?.[0]) {
      return null;
    }

    setIsProcessing(true);
    try {
      return await processPickedAsset(pickerResult.assets[0], 'camera');
    } catch (error) {
      console.warn('Failed to process captured vendor logo:', error);
      showAlert({
        title: 'Image Error',
        description:
          error instanceof Error
            ? error.message
            : 'Could not process the captured photo. Please try again.',
        destructive: true,
      });
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [showAlert]);

  return {
    isProcessing,
    pickFromGallery,
    captureFromCamera,
  };
}

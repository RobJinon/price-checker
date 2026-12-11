import * as Haptics from 'expo-haptics';
import { Camera, Image as ImageIcon, Link2, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { Textarea } from '@/components/ui/textarea';
import { VendorAvatar } from '@/components/vendor-avatar';
import { useAlertDialog } from '@/context/alert-dialog-context';
import { NewVendorInput, useProducts } from '@/context/products-context';
import { useAppTheme } from '@/context/theme-context';
import { Vendor, VENDOR_CATEGORIES, VendorCategory } from '@/data/mock-vendors';
import { useKeyboardDialogOffset } from '@/hooks/use-keyboard-dialog-offset';
import {
  PickedVendorLogo,
  useVendorLogoPicker,
} from '@/hooks/use-vendor-logo-picker';
import {
  extractVendorLogoStoragePath,
  isValidVendorLogoUrl,
} from '@/lib/vendor-helpers';


type VendorFormDialogProps = {
  open: boolean;
  editingVendor: Vendor | null;
  onClose: () => void;
};

export function VendorFormDialog({
  open,
  editingVendor,
  onClose,
}: VendorFormDialogProps) {
  const { vendors, addVendor, updateVendor } = useProducts();
  const { showAlert } = useAlertDialog();
  const { colors } = useAppTheme();
  const { isProcessing, pickFromGallery, captureFromCamera } =
    useVendorLogoPicker();
  const scrollViewRef = useRef<ScrollView>(null);
  const { animatedDialogStyle, resetKeyboardOffset } = useKeyboardDialogOffset();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<VendorCategory>('supermarket');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [pickedLogo, setPickedLogo] = useState<PickedVendorLogo | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [isUrlInputOpen, setIsUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [previewLoadError, setPreviewLoadError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    resetKeyboardOffset();
    if (editingVendor) {
      const existingUrl = editingVendor.logoUrl ?? null;
      const isUploadedLogo = Boolean(extractVendorLogoStoragePath(existingUrl));
      setName(editingVendor.name);
      setCategory(editingVendor.category);
      setLocation(editingVendor.location);
      setDescription(editingVendor.description);
      setPickedLogo(null);
      setLogoUrl(existingUrl);
      setIsUrlInputOpen(false);
      setUrlDraft(existingUrl && !isUploadedLogo ? existingUrl : '');
      setUrlError(null);
      setPreviewLoadError(false);
      setIsSaving(false);
    } else {
      setName('');
      setCategory('supermarket');
      setLocation('');
      setDescription('');
      setPickedLogo(null);
      setLogoUrl(null);
      setIsUrlInputOpen(false);
      setUrlDraft('');
      setUrlError(null);
      setPreviewLoadError(false);
      setIsSaving(false);
    }
  }, [editingVendor, open, resetKeyboardOffset]);

  const trimmedName = name.trim();
  const isDuplicateName = vendors.some(
    (v) =>
      v.name.toLowerCase() === trimmedName.toLowerCase() &&
      v.id !== editingVendor?.id
  );
  const isValid = Boolean(trimmedName) && !isDuplicateName;

  const previewLogoUrl = pickedLogo?.uri ?? logoUrl;
  const hasLogo = Boolean(previewLogoUrl);
  const isBusy = isSaving || isProcessing;

  const logoStatusText = isProcessing
    ? 'Processing image...'
    : pickedLogo
      ? pickedLogo.source === 'camera'
        ? 'Photo ready to upload on save'
        : 'Image ready to upload on save'
      : previewLoadError && previewLogoUrl
        ? 'Could not load image — showing initials fallback'
        : logoUrl
          ? extractVendorLogoStoragePath(logoUrl)
            ? 'Uploaded store logo'
            : 'External image URL'
          : 'No logo — showing initials fallback';

  const handlePickGallery = async () => {
    const result = await pickFromGallery();
    if (!result) return;
    Haptics.selectionAsync();
    setPickedLogo(result);
    setIsUrlInputOpen(false);
    setUrlError(null);
    setPreviewLoadError(false);
  };

  const handleCaptureCamera = async () => {
    const result = await captureFromCamera();
    if (!result) return;
    Haptics.selectionAsync();
    setPickedLogo(result);
    setIsUrlInputOpen(false);
    setUrlError(null);
    setPreviewLoadError(false);
  };

  const handleToggleUrl = () => {
    Haptics.selectionAsync();
    setIsUrlInputOpen((prev) => !prev);
    setUrlError(null);
  };

  const handleApplyUrl = () => {
    const trimmedUrl = urlDraft.trim();
    if (!trimmedUrl) {
      Haptics.selectionAsync();
      setPickedLogo(null);
      setLogoUrl(null);
      setIsUrlInputOpen(false);
      setUrlError(null);
      setPreviewLoadError(false);
      return;
    }

    if (!isValidVendorLogoUrl(trimmedUrl)) {
      setUrlError('Enter a valid http:// or https:// image URL.');
      return;
    }

    Haptics.selectionAsync();
    setPickedLogo(null);
    setLogoUrl(trimmedUrl);
    setUrlError(null);
    setPreviewLoadError(false);
    setIsUrlInputOpen(false);
  };

  const handleRemoveLogo = () => {
    Haptics.selectionAsync();
    setPickedLogo(null);
    setLogoUrl(null);
    setUrlDraft('');
    setUrlError(null);
    setPreviewLoadError(false);
  };

  const handleSubmit = async () => {
    if (!isValid || isBusy) return;

    let resolvedLogoUrl = logoUrl;
    if (!pickedLogo && isUrlInputOpen && urlDraft.trim()) {
      const candidateUrl = urlDraft.trim();
      if (!isValidVendorLogoUrl(candidateUrl)) {
        setUrlError('Enter a valid http:// or https:// image URL.');
        return;
      }
      resolvedLogoUrl = candidateUrl;
    }

    setIsSaving(true);
    try {
      const payload: NewVendorInput = {
        name: trimmedName,
        category,
        location,
        description,
        ...(pickedLogo ? { logoFile: pickedLogo } : { logoUrl: resolvedLogoUrl }),
      };

      if (editingVendor) {
        await updateVendor(editingVendor.id, payload);
      } else {
        await addVendor(payload);
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
    } catch (error) {
      console.warn('Failed to save store:', error);
      showAlert({
        title: 'Could Not Save Store',
        description:
          error instanceof Error
            ? error.message
            : 'Please check your connection and try again.',
        destructive: true,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isBusy) onClose();
      }}
    >
      <DialogContent className="max-h-full w-[92vw] max-w-md border-0 bg-transparent p-0 shadow-none">
        <Animated.View
          style={animatedDialogStyle}
          className="gap-4 rounded-lg border border-border bg-background p-6 shadow-lg"
        >
          <DialogHeader>
            <DialogTitle>{editingVendor ? 'Edit Store' : 'Add New Store'}</DialogTitle>
            <DialogDescription>
              {editingVendor
                ? 'Update store details, logo, category, or location.'
                : 'Add a supermarket, wet market, sari-sari store, or online shop.'}
            </DialogDescription>
          </DialogHeader>

          <ScrollView
            ref={scrollViewRef}
            className="max-h-[26rem] flex-shrink"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            <View className="gap-3.5 py-1 pr-1" onStartShouldSetResponder={() => true}>
              <View className="gap-1.5">
                <Label nativeID="store-logo">Store Logo / Picture</Label>
                <View className="gap-3 rounded-xl border border-border bg-secondary/40 p-3">
                  <View className="flex-row items-center gap-3.5">
                    <VendorAvatar
                      name={trimmedName || 'Store'}
                      logoUrl={previewLogoUrl}
                      size="lg"
                      onImageError={() => setPreviewLoadError(true)}
                    />
                    <View className="flex-1 gap-0.5">
                      <Text className="text-xs font-semibold text-foreground">
                        {logoStatusText}
                      </Text>
                      <Text className="text-xs text-muted-foreground">
                        Gallery, Camera, or Image URL. Resized automatically on save.
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onPress={handlePickGallery}
                    >
                      <Icon as={ImageIcon} size={14} />
                      <Text>Gallery</Text>
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onPress={handleCaptureCamera}
                    >
                      <Icon as={Camera} size={14} />
                      <Text>Camera</Text>
                    </Button>

                    <Button
                      variant={isUrlInputOpen ? 'default' : 'secondary'}
                      size="sm"
                      disabled={isBusy}
                      onPress={handleToggleUrl}
                    >
                      <Icon as={Link2} size={14} />
                      <Text>Paste URL</Text>
                    </Button>

                    {hasLogo && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onPress={handleRemoveLogo}
                        className="border-destructive/40"
                      >
                        <Icon as={Trash2} size={14} className="text-destructive" />
                        <Text className="text-destructive">Remove</Text>
                      </Button>
                    )}
                  </View>

                  {isUrlInputOpen && (
                    <View className="gap-1.5">
                      <View className="flex-row items-center gap-2">
                        <Input
                          aria-labelledby="store-logo"
                          className="flex-1"
                          placeholder="https://example.com/store-logo.png"
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="url"
                          value={urlDraft}
                          onChangeText={(text) => {
                            setUrlDraft(text);
                            setUrlError(null);
                          }}
                          editable={!isBusy}
                        />
                        <Button size="sm" disabled={isBusy} onPress={handleApplyUrl}>
                          <Text>Apply</Text>
                        </Button>
                      </View>
                      {Boolean(urlError) && (
                        <Text className="text-xs text-destructive">{urlError}</Text>
                      )}
                    </View>
                  )}
                </View>
              </View>

              <View className="gap-1.5">
                <Label nativeID="store-name">Store / Shop Name *</Label>
                <Input
                  aria-labelledby="store-name"
                  placeholder="e.g. Jaro Public Market, Iloilo Supermart"
                  value={name}
                  onChangeText={setName}
                />
                {isDuplicateName && (
                  <Text className="text-xs text-destructive">
                    A store with this name already exists.
                  </Text>
                )}
              </View>

              <View className="gap-1.5">
                <Label nativeID="store-category">Category *</Label>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View className="flex-row gap-1.5 py-0.5">
                    {VENDOR_CATEGORIES.map((cat) => {
                      const selected = category === cat.value;
                      return (
                        <Pressable
                          key={cat.value}
                          onPress={() => setCategory(cat.value)}
                          className={`rounded-full border px-3 py-1.5 ${
                            selected
                              ? 'border-primary bg-primary'
                              : 'border-border bg-secondary'
                          }`}
                        >
                          <Text
                            className={`text-xs ${
                              selected
                                ? 'font-semibold text-primary-foreground'
                                : 'text-secondary-foreground'
                            }`}
                          >
                            {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>

              <View className="gap-1.5">
                <Label nativeID="store-location">Location / Branch</Label>
                <Input
                  aria-labelledby="store-location"
                  placeholder="e.g. SM City Iloilo, Mandurriao or Online"
                  value={location}
                  onChangeText={setLocation}
                />
              </View>

              <View className="gap-1.5">
                <Label nativeID="store-description">Description</Label>
                <Textarea
                  aria-labelledby="store-description"
                  placeholder="Notes about this store, operating hours, or specialties..."
                  value={description}
                  onChangeText={setDescription}
                  onFocus={() => {
                    setTimeout(() => {
                      scrollViewRef.current?.scrollToEnd({ animated: true });
                    }, 150);
                  }}
                />
              </View>
            </View>
          </ScrollView>

          <DialogFooter className="flex-row gap-3">
            <Button
              variant="outline"
              className="flex-1"
              disabled={isBusy}
              onPress={onClose}
            >
              <Text>Cancel</Text>
            </Button>
            <Button
              className="flex-1"
              disabled={!isValid || isBusy}
              onPress={handleSubmit}
            >
              {isSaving && (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              )}
              <Text>
                {isSaving
                  ? 'Saving...'
                  : editingVendor
                    ? 'Save Changes'
                    : 'Add Store'}
              </Text>
            </Button>
          </DialogFooter>
        </Animated.View>
      </DialogContent>
    </Dialog>
  );
}
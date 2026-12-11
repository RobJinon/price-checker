import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { getVendorInitials, normalizeVendorLogoUrl } from '@/lib/vendor-helpers';

export type VendorAvatarSize = 'xs' | 'sm' | 'md' | 'lg';

export type VendorAvatarProps = {
  name?: string | null;
  logoUrl?: string | null;
  size?: VendorAvatarSize;
  className?: string;
  onImageError?: () => void;
};

const SIZE_CONFIG: Record<
  VendorAvatarSize,
  { boxClass: string; radiusClass: string; padding: number; textClass: string }
> = {
  xs: { boxClass: 'h-6 w-6', radiusClass: 'rounded-md', padding: 2, textClass: 'text-[10px]' },
  sm: { boxClass: 'h-8 w-8', radiusClass: 'rounded-lg', padding: 3, textClass: 'text-xs' },
  md: { boxClass: 'h-10 w-10', radiusClass: 'rounded-xl', padding: 4, textClass: 'text-[13px]' },
  lg: { boxClass: 'h-16 w-16', radiusClass: 'rounded-2xl', padding: 6, textClass: 'text-xl' },
};

export function VendorAvatar({
  name,
  logoUrl,
  size = 'md',
  className,
  onImageError,
}: VendorAvatarProps) {
  const normalizedUrl = normalizeVendorLogoUrl(logoUrl);
  const [hasError, setHasError] = useState(false);
  const config = SIZE_CONFIG[size];

  useEffect(() => {
    setHasError(false);
  }, [normalizedUrl]);

  if (normalizedUrl && !hasError) {
    return (
      <View
        className={cn(
          'shrink-0 items-center justify-center overflow-hidden border border-border bg-white',
          config.boxClass,
          config.radiusClass,
          className
        )}
        style={{ padding: config.padding }}
      >
        <Image
          source={{ uri: normalizedUrl }}
          style={{ width: '100%', height: '100%' }}
          contentFit="contain"
          contentPosition="center"
          cachePolicy="memory-disk"
          transition={150}
          accessibilityLabel={name ? `${name} logo` : 'Store logo'}
          onError={() => {
            setHasError(true);
            onImageError?.();
          }}
        />
      </View>
    );
  }

  return (
    <View
      accessibilityLabel={name ? `${name} initials` : 'Store initials'}
      className={cn(
        'shrink-0 items-center justify-center border border-primary/30 bg-primary/15',
        config.boxClass,
        config.radiusClass,
        className
      )}
    >
      <Text
        numberOfLines={1}
        className={cn('font-bold tracking-tight text-brand-text', config.textClass)}
      >
        {getVendorInitials(name)}
      </Text>
    </View>
  );
}

import Constants from 'expo-constants';
import QRCode from 'qrcode';
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export function resolveActiveAppScheme(): string {
  const raw = Constants.expoConfig?.scheme;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].trim()) {
    return raw[0].trim();
  }
  return 'price-checker';
}

type NoteQrCodeProps = {
  value: string;
  size?: number;
};

/**
 * Pure-JS vector SVG QR code rendered via `qrcode` + `react-native-svg`.
 * Always draws on a crisp white quiet-zone card so cameras scan reliably in Dark & AMOLED themes.
 */
export function NoteQrCode({ value, size = 188 }: NoteQrCodeProps) {
  const qr = useMemo(() => {
    try {
      const generated = QRCode.create(value || 'price-checker', {
        errorCorrectionLevel: 'M',
      });
      const matrix = generated.modules;
      const count = matrix.size;
      const quietZone = 2;
      const parts: string[] = [];

      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (matrix.get(row, col)) {
            parts.push(`M${col + quietZone} ${row + quietZone}h1v1h-1z`);
          }
        }
      }

      return {
        viewBoxSize: count + quietZone * 2,
        pathData: parts.join(''),
      };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;

  return (
    <View className="items-center justify-center rounded-2xl border border-border bg-white p-3">
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
      >
        <Rect
          x={0}
          y={0}
          width={qr.viewBoxSize}
          height={qr.viewBoxSize}
          fill="#ffffff"
        />
        <Path d={qr.pathData} fill="#111827" />
      </Svg>
    </View>
  );
}

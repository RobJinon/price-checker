export type ThemeMode = 'system' | 'light' | 'dark';

export type SurfaceStyle = 'neutral' | 'amoled' | 'tinted';

export type PresetAccentId =
  | 'emerald'
  | 'teal'
  | 'cyan'
  | 'ocean'
  | 'indigo'
  | 'violet'
  | 'fuchsia'
  | 'rose'
  | 'orange'
  | 'amber'
  | 'lime'
  | 'monochrome';

export type ThemePresetId = PresetAccentId | 'custom';

export type ThemePreset = {
  id: PresetAccentId;
  label: string;
  /** Primary hex used for light-mode solid fills and swatch previews. */
  hex: string;
  /** Optional dark-mode solid fill hex (used by monochrome to invert dark/light). */
  darkHex?: string;
  /** True for grayscale monochrome theme (disables hue tinting on surfaces). */
  isMonochrome?: boolean;
};

export type ThemePreferences = {
  mode: ThemeMode;
  presetId: ThemePresetId;
  customHex: string;
  surfaceStyle: SurfaceStyle;
  /** Tinted surface intensity percentage [10, 100]. */
  tintIntensity: number;
};

export const THEME_STORAGE_KEY = '@price-checker/theme-preferences';
export const MIN_TINT_INTENSITY = 10;
export const MAX_TINT_INTENSITY = 100;
export const DEFAULT_TINT_INTENSITY = 50;

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'teal', label: 'Teal', hex: '#14b8a6' },
  { id: 'cyan', label: 'Cyan', hex: '#06b6d4' },
  { id: 'ocean', label: 'Ocean', hex: '#2563eb' },
  { id: 'indigo', label: 'Indigo', hex: '#4f46e5' },
  { id: 'violet', label: 'Violet', hex: '#7c3aed' },
  { id: 'fuchsia', label: 'Fuchsia', hex: '#c026d3' },
  { id: 'rose', label: 'Rose', hex: '#e11d48' },
  { id: 'orange', label: 'Orange', hex: '#f97316' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'lime', label: 'Lime', hex: '#84cc16' },
  {
    id: 'monochrome',
    label: 'Monochrome',
    hex: '#171717',
    darkHex: '#fafafa',
    isMonochrome: true,
  },
];

export const THEME_MODE_OPTIONS: {
  value: ThemeMode;
  label: string;
  description: string;
}[] = [
  { value: 'system', label: 'System', description: 'Follow device setting' },
  { value: 'light', label: 'Light', description: 'Always light' },
  { value: 'dark', label: 'Dark', description: 'Always dark' },
];

export const SURFACE_STYLE_OPTIONS: {
  value: SurfaceStyle;
  label: string;
  description: string;
}[] = [
  { value: 'neutral', label: 'Neutral', description: 'Crisp grayscale surfaces' },
  { value: 'amoled', label: 'AMOLED', description: 'True black in dark mode' },
  { value: 'tinted', label: 'Tinted', description: 'Subtle theme-tinted surfaces' },
];

export const DEFAULT_THEME_PREFERENCES: ThemePreferences = {
  mode: 'system',
  presetId: 'emerald',
  customHex: '#10b981',
  surfaceStyle: 'neutral',
  tintIntensity: DEFAULT_TINT_INTENSITY,
};

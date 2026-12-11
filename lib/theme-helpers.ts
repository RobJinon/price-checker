import {
  DEFAULT_THEME_PREFERENCES,
  DEFAULT_TINT_INTENSITY,
  MAX_TINT_INTENSITY,
  MIN_TINT_INTENSITY,
  PresetAccentId,
  SurfaceStyle,
  THEME_PRESETS,
  ThemeMode,
  ThemePreferences,
  ThemePreset,
  ThemePresetId,
} from '@/constants/themes';

export type RgbColor = {
  r: number;
  g: number;
  b: number;
};

export type HslColor = {
  /** Hue in degrees [0, 360]. */
  h: number;
  /** Saturation percentage [0, 100]. */
  s: number;
  /** Lightness percentage [0, 100]. */
  l: number;
};

export type ThemeSurfaceTokens = {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  border: string;
  input: string;
};

export type ResolvedThemeColors = {
  primary: string;
  primaryForeground: string;
  brandText: string;
  background: string;
  foreground: string;
  card: string;
  border: string;
  secondary: string;
  mutedForeground: string;
  destructive: string;
};

export type ResolvedThemePalette = {
  colorScheme: 'light' | 'dark';
  isDark: boolean;
  isMonochrome: boolean;
  accentHex: string;
  accentHsl: HslColor;
  cssVars: Record<`--${string}`, string>;
  colors: ResolvedThemeColors;
};

const VALID_MODES = new Set<ThemeMode>(['system', 'light', 'dark']);
const VALID_SURFACES = new Set<SurfaceStyle>(['neutral', 'amoled', 'tinted']);
const VALID_PRESETS = new Set<ThemePresetId>([
  ...THEME_PRESETS.map((preset) => preset.id),
  'custom',
]);

const WHITE_RGB: RgbColor = { r: 250, g: 250, b: 250 };
const NEAR_BLACK_RGB: RgbColor = { r: 9, g: 9, b: 11 };

const LIGHT_DESTRUCTIVE_HSL: HslColor = { h: 0, s: 84, l: 60 };
const DARK_DESTRUCTIVE_HSL: HslColor = { h: 0, s: 71, l: 59 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => `${ch}${ch}`)
      .join('');
    return `#${expanded}`;
  }
  if (/^[0-9a-f]{6}$/.test(cleaned)) {
    return `#${cleaned}`;
  }
  return null;
}

export function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHex(hex) ?? DEFAULT_THEME_PREFERENCES.customHex;
  const raw = normalized.slice(1);
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (value: number) =>
    clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function hexToHsl(hex: string): HslColor {
  return rgbToHsl(hexToRgb(hex));
}

export function hslToHex(hsl: HslColor): string {
  return rgbToHex(hslToRgb(hsl));
}

export function formatHslTriplet({ h, s, l }: HslColor): string {
  const hn = Math.round(((h % 360) + 360) % 360);
  const sn = Math.round(clamp(s, 0, 100));
  const ln = Math.round(clamp(l, 0, 100));
  return `${hn} ${sn}% ${ln}%`;
}

export function hslTripletToHex(triplet: string): string {
  const parts = triplet.trim().split(/\s+/);
  const h = Number.parseFloat(parts[0] ?? '0');
  const s = Number.parseFloat((parts[1] ?? '0').replace('%', ''));
  const l = Number.parseFloat((parts[2] ?? '0').replace('%', ''));
  return hslToHex({ h, s, l });
}

export function getRelativeLuminance({ r, g, b }: RgbColor): number {
  const linearize = (channel: number) => {
    const c = clamp(channel, 0, 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(a: RgbColor, b: RgbColor): number {
  const la = getRelativeLuminance(a);
  const lb = getRelativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastForegroundHsl(bgRgb: RgbColor): HslColor {
  const contrastWithWhite = getContrastRatio(bgRgb, WHITE_RGB);
  const contrastWithDark = getContrastRatio(bgRgb, NEAR_BLACK_RGB);
  return contrastWithWhite >= contrastWithDark
    ? { h: 0, s: 0, l: 98 }
    : { h: 240, s: 10, l: 4 };
}

/**
 * Derives a contrast-safe accent text color (WCAG AA >= 4.5:1) against the active card surface.
 */
export function deriveBrandTextHsl(
  accentHsl: HslColor,
  cardTriplet: string,
  isDark: boolean,
  isMonochrome: boolean
): HslColor {
  if (isMonochrome) {
    return isDark ? { h: 0, s: 0, l: 98 } : { h: 0, s: 0, l: 9 };
  }

  const cardRgb = hexToRgb(hslTripletToHex(cardTriplet));
  let candidate: HslColor = { ...accentHsl };

  if (isDark) {
    while (getContrastRatio(hslToRgb(candidate), cardRgb) < 4.5 && candidate.l < 88) {
      candidate = { ...candidate, l: Math.min(88, candidate.l + 2) };
    }
  } else {
    while (getContrastRatio(hslToRgb(candidate), cardRgb) < 4.5 && candidate.l > 12) {
      candidate = { ...candidate, l: Math.max(12, candidate.l - 2) };
    }
  }

  return candidate;
}

export function getThemePresetById(id: PresetAccentId): ThemePreset {
  return THEME_PRESETS.find((preset) => preset.id === id) ?? THEME_PRESETS[0];
}

export function parseThemePreferences(raw: unknown): ThemePreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_THEME_PREFERENCES };
  }

  const record = raw as Record<string, unknown>;
  const mode =
    typeof record.mode === 'string' && VALID_MODES.has(record.mode as ThemeMode)
      ? (record.mode as ThemeMode)
      : DEFAULT_THEME_PREFERENCES.mode;

  const presetId =
    typeof record.presetId === 'string' && VALID_PRESETS.has(record.presetId as ThemePresetId)
      ? (record.presetId as ThemePresetId)
      : DEFAULT_THEME_PREFERENCES.presetId;

  const customHex =
    typeof record.customHex === 'string'
      ? (normalizeHex(record.customHex) ?? DEFAULT_THEME_PREFERENCES.customHex)
      : DEFAULT_THEME_PREFERENCES.customHex;

  const surfaceStyle =
    typeof record.surfaceStyle === 'string' &&
    VALID_SURFACES.has(record.surfaceStyle as SurfaceStyle)
      ? (record.surfaceStyle as SurfaceStyle)
      : DEFAULT_THEME_PREFERENCES.surfaceStyle;

  const tintIntensity =
    typeof record.tintIntensity === 'number' && Number.isFinite(record.tintIntensity)
      ? Math.round(clamp(record.tintIntensity, MIN_TINT_INTENSITY, MAX_TINT_INTENSITY))
      : DEFAULT_THEME_PREFERENCES.tintIntensity;

  return { mode, presetId, customHex, surfaceStyle, tintIntensity };
}

export function buildSurfaceTokens(
  isDark: boolean,
  surfaceStyle: SurfaceStyle,
  accentHsl: HslColor,
  isMonochrome: boolean,
  tintIntensity: number = DEFAULT_TINT_INTENSITY
): ThemeSurfaceTokens {
  if (surfaceStyle === 'amoled' && isDark) {
    return {
      background: '0 0% 0%',
      foreground: '0 0% 98%',
      card: '0 0% 4%',
      cardForeground: '0 0% 98%',
      popover: '0 0% 5%',
      popoverForeground: '0 0% 98%',
      secondary: '0 0% 10%',
      secondaryForeground: '0 0% 98%',
      muted: '0 0% 10%',
      mutedForeground: '0 0% 62%',
      accent: '0 0% 11%',
      accentForeground: '0 0% 98%',
      border: '0 0% 13%',
      input: '0 0% 13%',
    };
  }

  if (surfaceStyle === 'tinted' && !isMonochrome && accentHsl.s >= 8) {
    const h = Math.round(((accentHsl.h % 360) + 360) % 360);
    const t = clamp(tintIntensity, MIN_TINT_INTENSITY, MAX_TINT_INTENSITY) / 100;

    if (isDark) {
      const bgSat = Math.round(10 + t * 42);
      const bgLight = Math.round(6 + t * 7);
      const cardSat = Math.round(10 + t * 36);
      const cardLight = Math.round(11 + t * 8);
      const secSat = Math.round(10 + t * 30);
      const secLight = Math.round(17 + t * 8);
      const borderSat = Math.round(10 + t * 28);
      const borderLight = Math.round(20 + t * 9);
      const mutedFgSat = Math.round(10 + t * 14);

      return {
        background: `${h} ${bgSat}% ${bgLight}%`,
        foreground: `${h} 15% 97%`,
        card: `${h} ${cardSat}% ${cardLight}%`,
        cardForeground: `${h} 15% 97%`,
        popover: `${h} ${cardSat}% ${cardLight}%`,
        popoverForeground: `${h} 15% 97%`,
        secondary: `${h} ${secSat}% ${secLight}%`,
        secondaryForeground: `${h} 15% 97%`,
        muted: `${h} ${secSat}% ${secLight}%`,
        mutedForeground: `${h} ${mutedFgSat}% 68%`,
        accent: `${h} ${secSat}% ${secLight + 1}%`,
        accentForeground: `${h} 15% 97%`,
        border: `${h} ${borderSat}% ${borderLight}%`,
        input: `${h} ${borderSat}% ${borderLight}%`,
      };
    }

    const bgSat = Math.round(12 + t * 50);
    const bgLight = Math.round(98 - t * 7);
    const cardSat = Math.round(6 + t * 36);
    const cardLight = Math.round(100 - t * 3);
    const secSat = Math.round(12 + t * 40);
    const secLight = Math.round(94 - t * 7);
    const borderSat = Math.round(12 + t * 34);
    const borderLight = Math.round(89 - t * 9);
    const mutedFgSat = Math.round(10 + t * 18);

    return {
      background: `${h} ${bgSat}% ${bgLight}%`,
      foreground: `${h} 25% 7%`,
      card: `${h} ${cardSat}% ${cardLight}%`,
      cardForeground: `${h} 25% 7%`,
      popover: `${h} ${cardSat}% ${cardLight}%`,
      popoverForeground: `${h} 25% 7%`,
      secondary: `${h} ${secSat}% ${secLight}%`,
      secondaryForeground: `${h} 25% 11%`,
      muted: `${h} ${secSat}% ${secLight}%`,
      mutedForeground: `${h} ${mutedFgSat}% 39%`,
      accent: `${h} ${secSat}% ${secLight}%`,
      accentForeground: `${h} 25% 11%`,
      border: `${h} ${borderSat}% ${borderLight}%`,
      input: `${h} ${borderSat}% ${borderLight}%`,
    };
  }

  if (isDark) {
    return {
      background: '0 0% 13%',
      foreground: '0 0% 98%',
      card: '0 0% 18%',
      cardForeground: '0 0% 98%',
      popover: '0 0% 19%',
      popoverForeground: '0 0% 98%',
      secondary: '0 0% 24%',
      secondaryForeground: '0 0% 98%',
      muted: '0 0% 24%',
      mutedForeground: '0 0% 71%',
      accent: '0 0% 24%',
      accentForeground: '0 0% 98%',
      border: '0 0% 27%',
      input: '0 0% 27%',
    };
  }

  return {
    background: '0 0% 100%',
    foreground: '0 0% 4%',
    card: '0 0% 100%',
    cardForeground: '0 0% 4%',
    popover: '0 0% 100%',
    popoverForeground: '0 0% 4%',
    secondary: '0 0% 96%',
    secondaryForeground: '0 0% 9%',
    muted: '0 0% 96%',
    mutedForeground: '0 0% 45%',
    accent: '0 0% 96%',
    accentForeground: '0 0% 9%',
    border: '0 0% 90%',
    input: '0 0% 90%',
  };
}

export function resolveThemePalette(
  preferences: ThemePreferences,
  effectiveColorScheme: 'light' | 'dark'
): ResolvedThemePalette {
  const isDark = effectiveColorScheme === 'dark';
  const preset =
    preferences.presetId === 'custom'
      ? null
      : getThemePresetById(preferences.presetId);
  const isMonochrome = Boolean(preset?.isMonochrome);

  const accentHex = preset
    ? (isDark && preset.darkHex ? preset.darkHex : preset.hex)
    : (normalizeHex(preferences.customHex) ?? DEFAULT_THEME_PREFERENCES.customHex);

  const accentRgb = hexToRgb(accentHex);
  const accentHsl = rgbToHsl(accentRgb);
  const surfaces = buildSurfaceTokens(
    isDark,
    preferences.surfaceStyle,
    accentHsl,
    isMonochrome,
    preferences.tintIntensity
  );

  const primaryForegroundHsl = getContrastForegroundHsl(accentRgb);
  const brandTextHsl = deriveBrandTextHsl(accentHsl, surfaces.card, isDark, isMonochrome);
  const destructiveHsl = isDark ? DARK_DESTRUCTIVE_HSL : LIGHT_DESTRUCTIVE_HSL;

  const primaryTriplet = formatHslTriplet(accentHsl);
  const primaryForegroundTriplet = formatHslTriplet(primaryForegroundHsl);
  const brandTextTriplet = formatHslTriplet(brandTextHsl);
  const destructiveTriplet = formatHslTriplet(destructiveHsl);

  const cssVars: Record<`--${string}`, string> = {
    '--background': surfaces.background,
    '--foreground': surfaces.foreground,
    '--card': surfaces.card,
    '--card-foreground': surfaces.cardForeground,
    '--popover': surfaces.popover,
    '--popover-foreground': surfaces.popoverForeground,
    '--primary': primaryTriplet,
    '--primary-foreground': primaryForegroundTriplet,
    '--brand-text': brandTextTriplet,
    '--secondary': surfaces.secondary,
    '--secondary-foreground': surfaces.secondaryForeground,
    '--muted': surfaces.muted,
    '--muted-foreground': surfaces.mutedForeground,
    '--accent': surfaces.accent,
    '--accent-foreground': surfaces.accentForeground,
    '--destructive': destructiveTriplet,
    '--border': surfaces.border,
    '--input': surfaces.input,
    '--ring': primaryTriplet,
  };

  const colors: ResolvedThemeColors = {
    primary: accentHex,
    primaryForeground: hslToHex(primaryForegroundHsl),
    brandText: hslToHex(brandTextHsl),
    background: hslTripletToHex(surfaces.background),
    foreground: hslTripletToHex(surfaces.foreground),
    card: hslTripletToHex(surfaces.card),
    border: hslTripletToHex(surfaces.border),
    secondary: hslTripletToHex(surfaces.secondary),
    mutedForeground: hslTripletToHex(surfaces.mutedForeground),
    destructive: hslToHex(destructiveHsl),
  };

  return {
    colorScheme: effectiveColorScheme,
    isDark,
    isMonochrome,
    accentHex,
    accentHsl,
    cssVars,
    colors,
  };
}

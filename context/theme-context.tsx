import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ThemeProvider as NavigationThemeProvider,
  type Theme as NavigationTheme,
} from 'expo-router/react-navigation';
import * as SystemUI from 'expo-system-ui';
import { useColorScheme as useNativeWindColorScheme, vars } from 'nativewind';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  useColorScheme as useRNColorScheme,
  View,
} from 'react-native';

import {
  DEFAULT_THEME_PREFERENCES,
  MAX_TINT_INTENSITY,
  MIN_TINT_INTENSITY,
  PresetAccentId,
  SurfaceStyle,
  THEME_STORAGE_KEY,
  ThemeMode,
  ThemePreferences,
} from '@/constants/themes';
import { buildNavTheme } from '@/lib/theme';
import {
  normalizeHex,
  parseThemePreferences,
  ResolvedThemeColors,
  resolveThemePalette,
} from '@/lib/theme-helpers';

type AppThemeContextValue = {
  preferences: ThemePreferences;
  isHydrated: boolean;
  colorScheme: 'light' | 'dark';
  isDark: boolean;
  isMonochrome: boolean;
  accentHex: string;
  colors: ResolvedThemeColors;
  navTheme: NavigationTheme;
  setMode: (mode: ThemeMode) => void;
  setPreset: (presetId: PresetAccentId) => void;
  setCustomHex: (hex: string) => void;
  setSurfaceStyle: (surfaceStyle: SurfaceStyle) => void;
  setTintIntensity: (tintIntensity: number) => void;
  resetTheme: () => void;
};

const ThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const { colorScheme: nwColorScheme, setColorScheme } = useNativeWindColorScheme();
  const rnColorScheme = useRNColorScheme();
  // NativeWind's useColorScheme() returns a new setColorScheme function every render;
  // keep it in a ref so mount/sync effects never re-run on unrelated renders.
  const setColorSchemeRef = useRef(setColorScheme);
  setColorSchemeRef.current = setColorScheme;

  const [preferences, setPreferences] = useState<ThemePreferences>(
    DEFAULT_THEME_PREFERENCES
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const hasUserEditedRef = useRef(false);

  // Hydrate persisted theme preferences from AsyncStorage once on mount.
  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (!isMounted || hasUserEditedRef.current) return;
        if (raw) {
          const parsed = parseThemePreferences(JSON.parse(raw));
          setPreferences(parsed);
          setColorSchemeRef.current(parsed.mode);
        }
      } catch (error) {
        console.warn('Failed to load theme preferences:', error);
      } finally {
        if (isMounted) setIsHydrated(true);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  // Keep NativeWind colorScheme in sync with the selected appearance mode.
  useEffect(() => {
    if (!isHydrated) return;
    setColorSchemeRef.current(preferences.mode);
  }, [isHydrated, preferences.mode]);

  // Persist theme preferences with a short debounce so color slider drags don't thrash storage.
  useEffect(() => {
    if (!isHydrated || !hasUserEditedRef.current) return;
    const timer = setTimeout(() => {
      void AsyncStorage.setItem(
        THEME_STORAGE_KEY,
        JSON.stringify(preferences)
      ).catch((error) => {
        console.warn('Failed to persist theme preferences:', error);
      });
    }, 150);

    return () => clearTimeout(timer);
  }, [isHydrated, preferences]);

  const effectiveColorScheme: 'light' | 'dark' =
    preferences.mode === 'light'
      ? 'light'
      : preferences.mode === 'dark'
        ? 'dark'
        : (nwColorScheme ?? (rnColorScheme === 'dark' ? 'dark' : 'light'));

  const palette = useMemo(
    () => resolveThemePalette(preferences, effectiveColorScheme),
    [preferences, effectiveColorScheme]
  );

  const navTheme = useMemo(
    () => buildNavTheme(palette.isDark, palette.colors),
    [palette.isDark, palette.colors]
  );

  // Always pass vars() from the very first render so NativeWind never remounts the root tree.
  const themeVarsStyle = useMemo(() => vars(palette.cssVars), [palette.cssVars]);

  // Keep native root window background aligned with Neutral / AMOLED / Tinted surfaces.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void SystemUI.setBackgroundColorAsync(palette.colors.background).catch(() => {
      // Ignore if native module is unavailable in current runtime.
    });
  }, [palette.colors.background]);

  const setMode = useCallback((mode: ThemeMode) => {
    hasUserEditedRef.current = true;
    setPreferences((prev) => (prev.mode === mode ? prev : { ...prev, mode }));
  }, []);

  const setPreset = useCallback((presetId: PresetAccentId) => {
    hasUserEditedRef.current = true;
    setPreferences((prev) =>
      prev.presetId === presetId ? prev : { ...prev, presetId }
    );
  }, []);

  const setCustomHex = useCallback((hex: string) => {
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    hasUserEditedRef.current = true;
    setPreferences((prev) =>
      prev.presetId === 'custom' && prev.customHex === normalized
        ? prev
        : { ...prev, presetId: 'custom', customHex: normalized }
    );
  }, []);

  const setSurfaceStyle = useCallback((surfaceStyle: SurfaceStyle) => {
    hasUserEditedRef.current = true;
    setPreferences((prev) =>
      prev.surfaceStyle === surfaceStyle ? prev : { ...prev, surfaceStyle }
    );
  }, []);

  const setTintIntensity = useCallback((tintIntensity: number) => {
    const clamped = Math.round(
      Math.min(MAX_TINT_INTENSITY, Math.max(MIN_TINT_INTENSITY, tintIntensity))
    );
    hasUserEditedRef.current = true;
    setPreferences((prev) =>
      prev.tintIntensity === clamped ? prev : { ...prev, tintIntensity: clamped }
    );
  }, []);

  const resetTheme = useCallback(() => {
    hasUserEditedRef.current = true;
    setPreferences({ ...DEFAULT_THEME_PREFERENCES });
  }, []);

  const value = useMemo<AppThemeContextValue>(
    () => ({
      preferences,
      isHydrated,
      colorScheme: palette.colorScheme,
      isDark: palette.isDark,
      isMonochrome: palette.isMonochrome,
      accentHex: palette.accentHex,
      colors: palette.colors,
      navTheme,
      setMode,
      setPreset,
      setCustomHex,
      setSurfaceStyle,
      setTintIntensity,
      resetTheme,
    }),
    [
      preferences,
      isHydrated,
      palette.colorScheme,
      palette.isDark,
      palette.isMonochrome,
      palette.accentHex,
      palette.colors,
      navTheme,
      setMode,
      setPreset,
      setCustomHex,
      setSurfaceStyle,
      setTintIntensity,
      resetTheme,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>
      <View style={themeVarsStyle} className="flex-1 bg-background">
        <NavigationThemeProvider value={navTheme}>{children}</NavigationThemeProvider>
      </View>
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): AppThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used within an AppThemeProvider');
  }
  return ctx;
}

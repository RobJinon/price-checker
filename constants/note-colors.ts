import { SurfaceStyle } from '@/constants/themes';
import { NoteColorId } from '@/data/notes-types';

export type NoteColorSurface = {
  bg: string;
  border: string;
};

export type NoteColorPreset = {
  id: NoteColorId;
  name: string;
  light: NoteColorSurface;
  dark: NoteColorSurface;
  amoled: NoteColorSurface;
};

export const NOTE_COLOR_PRESETS: readonly NoteColorPreset[] = [
  {
    id: 'default',
    name: 'Default',
    light: { bg: '#ffffff', border: '#e5e7eb' },
    dark: { bg: '#171717', border: '#2e2e2e' },
    amoled: { bg: '#0a0a0a', border: '#222222' },
  },
  {
    id: 'coral',
    name: 'Coral',
    light: { bg: '#fee2e2', border: '#fca5a5' },
    dark: { bg: '#3b1d1d', border: '#6b2c2c' },
    amoled: { bg: '#261111', border: '#5c2424' },
  },
  {
    id: 'peach',
    name: 'Peach',
    light: { bg: '#ffedd5', border: '#fdba74' },
    dark: { bg: '#3b2615', border: '#6e4522' },
    amoled: { bg: '#26180d', border: '#5c391b' },
  },
  {
    id: 'sand',
    name: 'Sand',
    light: { bg: '#fef3c7', border: '#fcd34d' },
    dark: { bg: '#382f15', border: '#665423' },
    amoled: { bg: '#241e0d', border: '#57471c' },
  },
  {
    id: 'mint',
    name: 'Mint',
    light: { bg: '#d1fae5', border: '#6ee7b7' },
    dark: { bg: '#153328', border: '#245c47' },
    amoled: { bg: '#0d211a', border: '#1d4d3b' },
  },
  {
    id: 'sage',
    name: 'Sage',
    light: { bg: '#e0f2fe', border: '#7dd3fc' },
    dark: { bg: '#152d3a', border: '#26536b' },
    amoled: { bg: '#0d1d26', border: '#1e4459' },
  },
  {
    id: 'fog',
    name: 'Fog',
    light: { bg: '#e0e7ff', border: '#a5b4fc' },
    dark: { bg: '#1e223d', border: '#384073' },
    amoled: { bg: '#131629', border: '#2d3460' },
  },
  {
    id: 'dusk',
    name: 'Dusk',
    light: { bg: '#ede9fe', border: '#c4b5fd' },
    dark: { bg: '#291f3d', border: '#4b3870' },
    amoled: { bg: '#1b1429', border: '#3e2d5e' },
  },
  {
    id: 'blossom',
    name: 'Blossom',
    light: { bg: '#fce7f3', border: '#f9a8d4' },
    dark: { bg: '#3b1c2d', border: '#6b2f51' },
    amoled: { bg: '#26111d', border: '#592543' },
  },
  {
    id: 'clay',
    name: 'Clay',
    light: { bg: '#f1f5f9', border: '#cbd5e1' },
    dark: { bg: '#242933', border: '#3f4756' },
    amoled: { bg: '#161920', border: '#323846' },
  },
] as const;

export const NOTE_COLOR_IDS: readonly NoteColorId[] = NOTE_COLOR_PRESETS.map((p) => p.id);

const NOTE_COLOR_MAP = new Map<NoteColorId, NoteColorPreset>(
  NOTE_COLOR_PRESETS.map((preset) => [preset.id, preset])
);

export function isValidNoteColorId(value: unknown): value is NoteColorId {
  return typeof value === 'string' && NOTE_COLOR_MAP.has(value as NoteColorId);
}

export function normalizeNoteColorId(value: unknown): NoteColorId {
  return isValidNoteColorId(value) ? value : 'default';
}

export function resolveNoteColorSurface(
  colorId: NoteColorId,
  theme: {
    isDark: boolean;
    surfaceStyle: SurfaceStyle;
    cardColor: string;
    borderColor: string;
  }
): NoteColorSurface {
  if (colorId === 'default') {
    return {
      bg: theme.cardColor,
      border: theme.borderColor,
    };
  }

  const preset = NOTE_COLOR_MAP.get(colorId);
  if (!preset) {
    return {
      bg: theme.cardColor,
      border: theme.borderColor,
    };
  }

  if (!theme.isDark) {
    return preset.light;
  }

  return theme.surfaceStyle === 'amoled' ? preset.amoled : preset.dark;
}

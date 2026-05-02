import { useSettingsStore, type ThemeMode } from '../lib/store/settingsStore';

// Mirrors c:/TablesManagement/frontend/src/index.css custom properties for dark mode.
// Light mode keeps the same accent system and typography, but flips the neutral surfaces.

type ThemeColors = {
  bg: {
    base: string;
    surface: string;
    elevated: string;
    overlay: string;
  };
  border: {
    subtle: string;
    default: string;
    strong: string;
  };
  text: {
    primary: string;
    secondary: string;
    muted: string;
  };
  accent: {
    amber: string;
    amberDim: string;
    green: string;
    greenDim: string;
    red: string;
    redDim: string;
    blue: string;
    blueDim: string;
    violet: string;
    violetDim: string;
    orange: string;
    orangeDim: string;
  };
};

const darkColors: ThemeColors = {
  bg: {
    base: '#0f0d0b',
    surface: '#1a1714',
    elevated: '#231f1b',
    overlay: '#2d2823',
  },
  border: {
    subtle: 'rgba(255,255,255,0.06)',
    default: 'rgba(255,255,255,0.10)',
    strong: 'rgba(255,255,255,0.18)',
  },
  text: {
    primary: '#f0ebe4',
    secondary: '#a89e93',
    muted: '#6b6259',
  },
  accent: {
    amber: '#e8a838',
    amberDim: 'rgba(232,168,56,0.15)',
    green: '#7a9e7e',
    greenDim: 'rgba(122,158,126,0.15)',
    red: '#c0614a',
    redDim: 'rgba(192,97,74,0.15)',
    blue: '#6b9fd4',
    blueDim: 'rgba(107,159,212,0.18)',
    violet: '#9b7fe8',
    violetDim: 'rgba(155,127,232,0.18)',
    orange: '#d4874a',
    orangeDim: 'rgba(212,135,74,0.18)',
  },
};

const lightColors: ThemeColors = {
  bg: {
    base: '#f7f1ea',
    surface: '#fffaf5',
    elevated: '#efe6dc',
    overlay: '#e3d7ca',
  },
  border: {
    subtle: 'rgba(27,23,20,0.06)',
    default: 'rgba(27,23,20,0.12)',
    strong: 'rgba(27,23,20,0.18)',
  },
  text: {
    primary: '#1b1714',
    secondary: '#5d5247',
    muted: '#8f8477',
  },
  accent: {
    amber: '#d8951f',
    amberDim: 'rgba(216,149,31,0.14)',
    green: '#5f8b64',
    greenDim: 'rgba(95,139,100,0.14)',
    red: '#b6543d',
    redDim: 'rgba(182,84,61,0.14)',
    blue: '#4f84bb',
    blueDim: 'rgba(79,132,187,0.15)',
    violet: '#8165d0',
    violetDim: 'rgba(129,101,208,0.15)',
    orange: '#c87435',
    orangeDim: 'rgba(200,116,53,0.15)',
  },
};

function getThemePalette(mode?: ThemeMode): ThemeColors {
  const resolvedMode = mode ?? useSettingsStore.getState().themeMode;
  return resolvedMode === 'light' ? lightColors : darkColors;
}

function createBranchProxy<K extends keyof ThemeColors>(key: K): ThemeColors[K] {
  return new Proxy({} as ThemeColors[K], {
    get(_target, prop) {
      return getThemePalette()[key][prop as keyof ThemeColors[K]];
    },
  });
}

export const colors = {
  bg: createBranchProxy('bg'),
  border: createBranchProxy('border'),
  text: createBranchProxy('text'),
  accent: createBranchProxy('accent'),
} as const;

export function getThemeColors(mode?: ThemeMode): ThemeColors {
  return getThemePalette(mode);
}

export const radius = {
  sm: 6,
  md: 10,
  lg: 16,
  xl: 24,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
} as const;

export const fonts = {
  display: 'PlusJakartaSans_700Bold',
  body: 'PlusJakartaSans_400Regular',
  bodyMedium: 'PlusJakartaSans_500Medium',
  bodySemiBold: 'PlusJakartaSans_600SemiBold',
  bodyBold: 'PlusJakartaSans_700Bold',
  mono: 'monospace',
} as const;

export const fontSize = {
  xs: 11,
  sm: 13,
  base: 15,
  md: 16,
  lg: 18,
  xl: 22,
  '2xl': 28,
} as const;

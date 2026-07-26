import type { ColorBlindnessMode } from '@/types/color';

export const COLOR_BLINDNESS_LABELS: Record<ColorBlindnessMode, string> = {
  none: 'None',
  'red-green': 'Red-Green',
  'blue-yellow': 'Blue-Yellow',
  complete: 'Complete',
};

export const COLOR_BLINDNESS_MODES: ColorBlindnessMode[] = ['none', 'red-green', 'blue-yellow', 'complete'];

/**
 * SVG filter ids defined in `ColorBlindnessFilters`, one per mode ('none'
 * needs no filter). "Red-Green" simulates deuteranopia specifically (the
 * most common form of red-green color blindness) rather than averaging it
 * with protanopia, and "Complete" is a luminance-only grayscale
 * (achromatopsia) - the same simplified 4-option grouping shown in the
 * Accessibility menu.
 */
const FILTER_IDS: Record<ColorBlindnessMode, string | null> = {
  none: null,
  'red-green': 'colorblind-red-green',
  'blue-yellow': 'colorblind-blue-yellow',
  complete: 'colorblind-complete',
};

/** CSS `filter` value simulating `mode` app-wide, or `undefined` for 'none'. */
export function colorBlindnessFilterStyle(mode: ColorBlindnessMode): string | undefined {
  const id = FILTER_IDS[mode];
  return id ? `url(#${id})` : undefined;
}

import { converter, formatHex } from 'culori';
import { contrastRatio } from './contrast';

const toLab = converter('lab');

/**
 * This planner deliberately always works in CIE Lab L* (0-100), independent
 * of the app-wide `analysisSpace` setting used elsewhere - it's specifically
 * a WCAG/lightness-token tool (ported from a standalone reference), not a
 * general multi-space analysis view, so it needs one fixed, well-understood
 * lightness scale rather than following whatever space the user has picked
 * for the 3D plot.
 */
export function labLightness(hex: string): number {
  return toLab(hex)?.l ?? 0;
}

/** Hex of a pure achromatic (0-chroma) gray at the given Lab L*, used for candidate probes that have no real hue. */
export function grayHexAtLightness(l: number): string {
  return formatHex({ mode: 'lab', l, a: 0, b: 0 });
}

/** Contrast ratio a candidate lightness-only probe would have against the background, via its equivalent gray hex. */
export function contrastForLightness(l: number, background: string): number {
  return contrastRatio(grayHexAtLightness(l), background);
}

export interface PlannerEntry {
  id: string;
  name: string;
  lightness: number;
  contrast: number;
  hex: string;
  isCandidate: boolean;
}

/**
 * Finds the single largest gap between adjacent lightness values (sorted
 * descending) and, if it's wide enough to be worth flagging, the midpoint
 * that would close it. Mirrors the reference tool's "gap callout".
 */
export function findLargestGap(
  entries: PlannerEntry[]
): { gap: number; midpoint: number; upper: PlannerEntry; lower: PlannerEntry } | null {
  if (entries.length < 2) return null;
  const sorted = [...entries].sort((a, b) => b.lightness - a.lightness);
  let best: { gap: number; upper: PlannerEntry; lower: PlannerEntry } | null = null;
  for (let i = 0; i < sorted.length - 1; i++) {
    const gap = sorted[i].lightness - sorted[i + 1].lightness;
    if (!best || gap > best.gap) best = { gap, upper: sorted[i], lower: sorted[i + 1] };
  }
  if (!best) return null;
  return { ...best, midpoint: Math.round((best.upper.lightness + best.lower.lightness) / 2) };
}

/** Evenly-graduated lightness values spanning [min, max] - CIE L* is engineered so equal steps read as equal perceptual steps. */
export function evenlySpacedLightness(min: number, max: number, steps: number): number[] {
  if (steps <= 1) return [max];
  const delta = (max - min) / (steps - 1);
  return Array.from({ length: steps }, (_, i) => Math.round(max - delta * i));
}

/**
 * The lightness steps the Palette ramp table is generated at: each core
 * brand color's own L*, plus any what-if candidate values from the
 * Lightness Planner - deduplicated (rounded to the nearest integer) and
 * sorted light to dark. This is what ties the Palette table to the
 * Planner rather than a fixed generic scale.
 */
export function derivedPaletteSteps(colorHexes: string[], candidateLightnesses: number[]): number[] {
  const rounded = [...colorHexes.map((hex) => labLightness(hex)), ...candidateLightnesses].map((v) =>
    Math.round(v)
  );
  return Array.from(new Set(rounded)).sort((a, b) => b - a);
}

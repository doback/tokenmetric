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

/**
 * Shared placement pass behind both "Optimise by lightness" and "Optimise by
 * contrast ratio": walk a fixed grid of target values, and for each one -
 *   - if a core value sits within `conflictDistance` of it, nudge the target
 *     to sit exactly `minSeparation` away from that core value instead (on
 *     whichever side the original grid point was already on), then drop the
 *     nudged target if it's still within `crowdingDistance` of some *other*
 *     core value or an earlier placement in this pass (the core it nudged
 *     away from doesn't count - `minSeparation` away from it is the point);
 *   - otherwise place it as-is.
 */
function placeGridCandidates(
  grid: number[],
  coreValues: number[],
  conflictDistance: number,
  minSeparation: number,
  crowdingDistance: number
): number[] {
  const placed: number[] = [];

  for (const point of grid) {
    let nearestCoreIndex = -1;
    let nearestDistance = Infinity;
    coreValues.forEach((core, i) => {
      const distance = Math.abs(core - point);
      if (distance <= conflictDistance && distance < nearestDistance) {
        nearestDistance = distance;
        nearestCoreIndex = i;
      }
    });

    if (nearestCoreIndex === -1) {
      placed.push(point);
      continue;
    }

    const nearestCore = coreValues[nearestCoreIndex];
    const target = point <= nearestCore ? nearestCore - minSeparation : nearestCore + minSeparation;
    const others = [...coreValues.filter((_, i) => i !== nearestCoreIndex), ...placed];
    const crowded = others.some((existing) => Math.abs(existing - target) <= crowdingDistance);
    if (!crowded) placed.push(target);
  }

  return placed;
}

const LIGHTNESS_GRID = Array.from({ length: 9 }, (_, i) => (i + 1) * 10); // 10, 20, ..., 90
const LIGHTNESS_CONFLICT_DISTANCE = 3;
const LIGHTNESS_MIN_SEPARATION = 5;
const LIGHTNESS_CROWDING_DISTANCE = 5;

/**
 * "Optimise by lightness": proposes a candidate at every multiple of 10 across
 * the 0-100 range, nudged away from real colors that sit too close to a grid
 * point. See `placeGridCandidates`.
 */
export function optimizeByLightness(coreLightnesses: number[]): number[] {
  return placeGridCandidates(
    LIGHTNESS_GRID,
    coreLightnesses,
    LIGHTNESS_CONFLICT_DISTANCE,
    LIGHTNESS_MIN_SEPARATION,
    LIGHTNESS_CROWDING_DISTANCE
  ).map((l) => Math.min(100, Math.max(0, l)));
}

// WCAG-anchored rather than evenly spaced across the whole 1-21 range: one
// candidate in each of the three bands WCAG actually cares about (below AA
// large, AA large-to-AA, AA-to-AAA), then evenly spaced candidates beyond
// AAA where there's no further named threshold to aim for.
const AA_LARGE = 3;
const AA = 4.5;
const AAA = 7;
const MAX_CONTRAST = 21;
const BEYOND_AAA_STEPS = 4;
const CONTRAST_GRID = [
  (1 + AA_LARGE) / 2,
  (AA_LARGE + AA) / 2,
  (AA + AAA) / 2,
  ...Array.from(
    { length: BEYOND_AAA_STEPS },
    (_, i) => AAA + ((MAX_CONTRAST - AAA) / BEYOND_AAA_STEPS) * (i + 1)
  ),
];
const CONTRAST_CONFLICT_DISTANCE = 0.5;
const CONTRAST_MIN_SEPARATION = 1;
const CONTRAST_CROWDING_DISTANCE = 1;

/**
 * Binary-searches the lightness (darker than the background) whose gray
 * probe hits `targetContrast` against `background`. Contrast is monotonic
 * from 1:1 at the background's own L* up to its darker-side max at L*=0, so
 * this always converges; a target past that max just converges to L*=0.
 */
function lightnessForDarkerContrast(targetContrast: number, background: string): number {
  const bgLightness = labLightness(background);
  let lo = 0;
  let hi = bgLightness;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (contrastForLightness(mid, background) > targetContrast) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/**
 * "Optimise by contrast ratio": same grid-placement logic as "Optimise by
 * lightness", but the grid, and the conflict/separation/crowding distances,
 * are in contrast-ratio units against `coreContrastRatios` (each core
 * color's actual contrast vs. the background). Candidates are generated on
 * the darker-than-background side only, then converted back to a lightness
 * so they can be stored as an ordinary `PlannerCandidate`.
 */
export function optimizeByContrast(coreContrastRatios: number[], background: string): number[] {
  return placeGridCandidates(
    CONTRAST_GRID,
    coreContrastRatios,
    CONTRAST_CONFLICT_DISTANCE,
    CONTRAST_MIN_SEPARATION,
    CONTRAST_CROWDING_DISTANCE
  )
    .map((c) => Math.max(1, c))
    .map((c) => lightnessForDarkerContrast(c, background));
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

/**
 * Tailwind-style index label for a step's position `i` (0-based) in a
 * light-to-dark sorted steps array - the lightest step is 100, the next is
 * 200, and so on. Shared by the Palette tab's cell numbers and the token
 * exporters so both name a given step identically.
 */
export function stepIndexLabel(i: number): number {
  return (i + 1) * 100;
}

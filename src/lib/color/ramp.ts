import { converter, formatHex, clampChroma } from 'culori';

const toLch = converter('lch');

/**
 * Generates a tint/shade ramp from a base hex color at the given lightness
 * steps: same hue and chroma, swept across each step via LCh (polar CIE
 * Lab). LCh rather than OKLCH specifically so a step value here means the
 * same thing as the Lightness Planner's L* scale (lib/color/
 * lightnessPlanner.ts) - the two are meant to share one numeric scale, e.g.
 * when the Palette table's steps are derived from the planner's entries.
 * Chroma is gamut-clamped per step via culori's `clampChroma` rather than
 * naive RGB clipping, which would otherwise shift the hue toward the
 * extremes.
 */
export function generateRampAtSteps(baseHex: string, steps: number[]): string[] {
  const base = toLch(baseHex) ?? { l: 0, c: 0, h: 0, mode: 'lch' as const };
  const hue = base.h ?? 0;
  const chroma = base.c ?? 0;

  return steps.map((l) => {
    const clamped = clampChroma({ mode: 'lch', l, c: chroma, h: hue }, 'lch', 'rgb');
    return formatHex(clamped);
  });
}

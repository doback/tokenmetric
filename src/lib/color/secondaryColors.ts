import { clampChroma, formatHex } from 'culori';
import type { BrandColor, Project, SecondaryAnchor, SecondaryColor } from '@/types/color';
import { labLightness } from './lightnessPlanner';

/** Epsilon for comparing requested vs. gamut-clamped chroma - floating point culori output, not an exact match. */
const CLAMP_EPSILON = 0.01;

export interface AnchorOption {
  anchor: SecondaryAnchor;
  label: string;
  lightness: number;
}

/**
 * Every current source a secondary color can inherit its lightness from -
 * one per core color (its own L*) and one per Lightness Planner candidate.
 * Backs the "Default lightness" anchor dropdown and the orphan re-anchor
 * picker, both from a single place.
 */
export function anchorOptions(project: Project): AnchorOption[] {
  const fromColors: AnchorOption[] = project.colors.map((c) => ({
    anchor: { source: 'color', refId: c.id },
    label: `${c.name} — L ${labLightness(c.hex).toFixed(0)}`,
    lightness: labLightness(c.hex),
  }));
  const fromCandidates: AnchorOption[] = project.candidates.map((c) => ({
    anchor: { source: 'candidate', refId: c.id },
    label: `Candidate — L ${c.lightness.toFixed(0)}`,
    lightness: c.lightness,
  }));
  return [...fromColors, ...fromCandidates].sort((a, b) => b.lightness - a.lightness);
}

/** The live L* a secondary color's anchor currently resolves to, or null if that source no longer exists. */
export function resolveAnchorLightness(anchor: SecondaryAnchor | null, project: Project): number | null {
  if (!anchor) return null;
  if (anchor.source === 'color') {
    const color = project.colors.find((c) => c.id === anchor.refId);
    return color ? labLightness(color.hex) : null;
  }
  const candidate = project.candidates.find((c) => c.id === anchor.refId);
  return candidate ? candidate.lightness : null;
}

export interface ResolvedSecondaryColor {
  hex: string;
  renderedChroma: number;
  isClamped: boolean;
  lightness: number;
}

/**
 * Resolves a secondary color to an actual renderable hex: live L* from its
 * anchor + its own hue/chroma, swept through LCh and gamut-clamped exactly
 * like `ramp.ts`'s `generateRampAtSteps` (same scale, same clamp call) so
 * tints/shades and secondary colors agree pixel-for-pixel at a shared step.
 * Returns null if the anchor is orphaned.
 */
export function resolveSecondaryColor(secondary: SecondaryColor, project: Project): ResolvedSecondaryColor | null {
  const lightness = resolveAnchorLightness(secondary.anchor, project);
  if (lightness === null) return null;

  const clamped = clampChroma({ mode: 'lch', l: lightness, c: secondary.chroma, h: secondary.hue }, 'lch', 'rgb');
  const renderedChroma = clamped.c ?? 0;
  return {
    hex: formatHex(clamped),
    renderedChroma,
    isClamped: renderedChroma < secondary.chroma - CLAMP_EPSILON,
    lightness,
  };
}

/**
 * Projects every resolvable secondary color into a plain `BrandColor`, so
 * the Lightness Planner, Palette, and 3D tabs - which only ever consume
 * `BrandColor[]` - pick them up with zero changes of their own. Orphaned
 * (unanchored) entries are dropped here; they still exist in the store and
 * render in the sidebar, they just have no lightness to plot yet.
 */
export function secondaryColorsToBrandColors(project: Project): BrandColor[] {
  return project.secondaryColors.flatMap((secondary): BrandColor[] => {
    const resolved = resolveSecondaryColor(secondary, project);
    if (!resolved) return [];
    return [{ id: secondary.id, name: secondary.name, hex: resolved.hex, inputFormat: 'hex', rawInput: resolved.hex }];
  });
}

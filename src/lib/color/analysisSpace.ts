import { converter } from 'culori';
import { activeBackground, type AnalysisSpace, type BrandColor, type ColorReadout, type Project } from '@/types/color';
import { contrastRatio } from './contrast';
import { hexToCam02Ucs } from './ciecam02';

const toOklab = converter('oklab');
const toLab = converter('lab');
const toLch = converter('lch');
const toHsl = converter('hsl');

export interface SpaceResult {
  lightness: number; // 0-100
  coords3d: { x: number; y: number; z: number };
  axisLabels: { x: string; y: string; z: string };
}

/**
 * Computes lightness + 3D coordinates for one hex color in the given
 * analysis space. This is the single place that knows how each space maps
 * to a 0-100 lightness value and a Cartesian x/y/z triple, so charts never
 * need to know which space is active. Exported so callers can plot colors
 * that don't exist as a `BrandColor` - e.g. generated ramp steps.
 */
export function computeInSpace(hex: string, space: AnalysisSpace): SpaceResult {
  switch (space) {
    case 'cam02ucs': {
      const { J, a, b } = hexToCam02Ucs(hex);
      return {
        lightness: J,
        coords3d: { x: a, y: b, z: J },
        axisLabels: { x: "a' (green-red)", y: "b' (blue-yellow)", z: "J' (lightness)" },
      };
    }
    case 'oklab': {
      const c = toOklab(hex) ?? { l: 0, a: 0, b: 0 };
      // culori's OKLab l/a/b are ~0-1 / ~-0.4-0.4; scale by 100 so this
      // space sits on a visually comparable range to the others.
      const l = (c.l ?? 0) * 100;
      const a = (c.a ?? 0) * 100;
      const b = (c.b ?? 0) * 100;
      return {
        lightness: l,
        coords3d: { x: a, y: b, z: l },
        axisLabels: { x: 'a (green-red)', y: 'b (blue-yellow)', z: 'L (lightness)' },
      };
    }
    case 'lab': {
      const c = toLab(hex) ?? { l: 0, a: 0, b: 0 };
      const l = c.l ?? 0;
      return {
        lightness: l,
        coords3d: { x: c.a ?? 0, y: c.b ?? 0, z: l },
        axisLabels: { x: 'a* (green-red)', y: 'b* (blue-yellow)', z: 'L* (lightness)' },
      };
    }
    case 'lch': {
      const c = toLch(hex) ?? { l: 0, c: 0, h: 0 };
      const l = c.l ?? 0;
      const chroma = c.c ?? 0;
      const hueRad = ((c.h ?? 0) * Math.PI) / 180;
      // Reconstruct Cartesian a/b from polar C/h so LCh can share the same
      // 3D-plot shape as the other spaces.
      return {
        lightness: l,
        coords3d: { x: chroma * Math.cos(hueRad), y: chroma * Math.sin(hueRad), z: l },
        axisLabels: { x: 'C·cos(h)', y: 'C·sin(h)', z: 'L* (lightness)' },
      };
    }
    case 'hsl': {
      const c = toHsl(hex) ?? { h: 0, s: 0, l: 0 };
      const l = (c.l ?? 0) * 100;
      const sat = (c.s ?? 0) * 100;
      const hueRad = ((c.h ?? 0) * Math.PI) / 180;
      return {
        lightness: l,
        coords3d: { x: sat * Math.cos(hueRad), y: sat * Math.sin(hueRad), z: l },
        axisLabels: { x: 'S·cos(h)', y: 'S·sin(h)', z: 'L (lightness)' },
      };
    }
  }
}

export function buildReadout(color: BrandColor, project: Project): ColorReadout {
  const { lightness, coords3d, axisLabels } = computeInSpace(color.hex, project.analysisSpace);
  return {
    color,
    lightness,
    contrast: contrastRatio(color.hex, activeBackground(project)),
    coords3d,
    axisLabels,
  };
}

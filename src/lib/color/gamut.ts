import { formatHex } from 'culori';
import type { AnalysisSpace } from '@/types/color';
import { computeInSpace } from './analysisSpace';

export interface GamutMesh {
  x: number[];
  y: number[];
  z: number[];
  /** One hex string per point, in the same order as x/y/z - for Plotly's mesh3d `vertexcolor`. */
  vertexColors: string[];
}

/**
 * Samples the sRGB cube's 6 outer faces (interior RGB values are always
 * less saturated than the surface, so only the faces matter for a gamut
 * boundary) and converts each sample into the given analysis space.
 * Rendered with Plotly's `alphahull: 0` (convex hull), this reproduces the
 * classic "sRGB gamut plotted in ___ color space" shape - an approximation
 * since perceptual spaces aren't perfectly convex, but accurate enough for
 * a faint reference layer to compare your palette against.
 */
export function sampleSrgbGamutSurface(space: AnalysisSpace, resolution = 16): GamutMesh {
  const x: number[] = [];
  const y: number[] = [];
  const z: number[] = [];
  const vertexColors: string[] = [];

  function addPoint(r: number, g: number, b: number) {
    const hex = formatHex({ mode: 'rgb', r, g, b });
    const { coords3d } = computeInSpace(hex, space);
    x.push(coords3d.x);
    y.push(coords3d.y);
    z.push(coords3d.z);
    vertexColors.push(hex);
  }

  const steps = Array.from({ length: resolution }, (_, i) => i / (resolution - 1));

  // Each of the 6 faces holds one channel fixed at 0 or 1, sweeping the other two.
  for (const u of steps) {
    for (const v of steps) {
      addPoint(0, u, v);
      addPoint(1, u, v);
      addPoint(u, 0, v);
      addPoint(u, 1, v);
      addPoint(u, v, 0);
      addPoint(u, v, 1);
    }
  }

  return { x, y, z, vertexColors };
}

import { wcagContrast } from 'culori';

/**
 * WCAG 2 contrast ratio between a color and the project's reference
 * background. Returns a value from 1 (identical) to 21 (black on white).
 *
 * This is deliberately isolated in its own module so swapping in APCA
 * later (phase 2) means adding `contrastApca()` here and branching on
 * `project.contrastFormula` in analysisSpace.ts - nothing in the
 * components needs to change.
 */
export function contrastRatio(hex: string, background: string): number {
  return wcagContrast(hex, background);
}

/** Black or white, whichever contrasts better against the given background - for readable text drawn directly on a swatch. */
export function readableTextColor(backgroundHex: string): string {
  const onBlack = contrastRatio('#1a1a1a', backgroundHex);
  const onWhite = contrastRatio('#f9f9f8', backgroundHex);
  return onWhite >= onBlack ? '#f9f9f8' : '#1a1a1a';
}

export type WcagLevel = 'fail' | 'AA-large' | 'AA' | 'AAA';

/** WCAG 2 pass/fail thresholds for normal-size text. */
export function wcagLevelForText(ratio: number): WcagLevel {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA-large';
  return 'fail';
}

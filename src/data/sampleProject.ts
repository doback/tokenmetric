import type { Project } from '@/types/color';

/**
 * Seed data: a lightness ramp in the default analysis space (CAM02-UCS,
 * J' 0-100) — white/yellow/green/red/blue/black landing at J' ≈
 * 100/80/60/40/20/0 respectively. Because CAM02 lightness varies a lot by
 * hue at equal HSL lightness (blue reads far darker than yellow at the same
 * saturation), each hex below was tuned per-hue to hit its J' target rather
 * than picking "textbook" RGB primaries.
 */
export const sampleProject: Project = {
  id: 'sample',
  name: 'Sample brand palette',
  background: '#FFFFFF',
  backgroundMode: 'light',
  analysisSpace: 'cam02ucs',
  stepNamingMode: 'index',
  contrastFormula: 'wcag2',
  candidates: [],
  secondaryColors: [],
  paletteOrder: [],
  sortedByLightness: false,
  colorBlindnessMode: 'none',
  colors: [
    { id: 'c1', name: 'White', hex: '#FFFFFF', inputFormat: 'hex', rawInput: '#FFFFFF' },
    { id: 'c2', name: 'Yellow', hex: '#DDBC12', inputFormat: 'hex', rawInput: '#DDBC12' },
    { id: 'c3', name: 'Green', hex: '#0DA527', inputFormat: 'hex', rawInput: '#0DA527' },
    { id: 'c4', name: 'Red', hex: '#9D250D', inputFormat: 'hex', rawInput: '#9D250D' },
    { id: 'c5', name: 'Blue', hex: '#082869', inputFormat: 'hex', rawInput: '#082869' },
    { id: 'c6', name: 'Black', hex: '#000000', inputFormat: 'hex', rawInput: '#000000' },
  ],
};

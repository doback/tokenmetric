/**
 * The color spaces a user can pick to drive BOTH the lightness axis of the
 * 2D chart and the axes of the 3D plot. Keeping this as a single setting
 * (rather than hard-coding CAM02 everywhere) is what lets us add more
 * spaces later without touching the chart components.
 */
export type AnalysisSpace = 'cam02ucs' | 'oklab' | 'lab' | 'lch' | 'hsl';

/**
 * How the Palette tab (and token export) labels each lightness step: 'index'
 * numbers steps positionally like Tailwind (lightest -> 100, next -> 200,
 * ...); 'value' labels each step with its actual L* (matching the
 * Lightness Planner's own scale, prefixed "L" in exports to disambiguate
 * from an index).
 */
export type StepNamingMode = 'index' | 'value';

export type InputFormat = 'hex' | 'rgb' | 'hsl';

/** Simulated vision deficiency applied as a display-only filter over the whole app (lib/colorBlindness.ts). */
export type ColorBlindnessMode = 'none' | 'red-green' | 'blue-yellow' | 'complete';

export interface BrandColor {
  id: string;
  name: string;
  /** Normalized, always-valid hex string, e.g. "#FF7A45". Source of truth. */
  hex: string;
  /** What format the user originally typed, purely for display in the input field. */
  inputFormat: InputFormat;
  /** The raw string the user typed, kept so we can show it back to them. */
  rawInput: string;
}

/** A what-if lightness probe from the Lightness Planner - never a real brand color, but persisted so it survives a refresh. */
export interface PlannerCandidate {
  id: string;
  lightness: number;
}

/** Points a secondary color at the real source of its lightness - a core color's own L*, or a planner candidate's. */
export interface SecondaryAnchor {
  source: 'color' | 'candidate';
  refId: string;
}

/**
 * A secondary/accent color: hue + chroma only, no stored lightness. Its L*
 * is always read live from `anchor`'s current source - `anchor: null` means
 * the color/candidate it was anchored to was deleted, so it has no
 * resolvable lightness right now (see lib/color/secondaryColors.ts) but is
 * kept around (not deleted) so the user's hue/chroma work isn't lost.
 */
export interface SecondaryColor {
  id: string;
  name: string;
  hue: number; // 0-360, LCh hue
  chroma: number;
  anchor: SecondaryAnchor | null;
}

export interface Project {
  id: string;
  name: string;
  /** Light mode reference color that contrast ratios are measured against. */
  background: string;
  /** Dark mode reference color - optional until the user adds one. */
  darkBackground?: string;
  /** Which of the two backgrounds above currently drives contrast calculations app-wide. */
  backgroundMode: 'light' | 'dark';
  colors: BrandColor[];
  /** What-if lightness probes from the Lightness Planner (lib/color/lightnessPlanner.ts's "Optimise" buttons, or manually added). */
  candidates: PlannerCandidate[];
  secondaryColors: SecondaryColor[];
  /**
   * User's drag-to-reorder order for the Create > Palette (and 3D) tabs,
   * as a flat list of `colors`/`secondaryColors` ids - separate from the
   * sidebar, which always keeps core colors and secondary colors in their
   * own two sections regardless of this order (see AppShell's `allColors`).
   * Empty until the user reorders; ids missing here (new colors, or an
   * empty array) fall back to core-colors-then-secondary-colors order, and
   * stale ids (removed colors) are silently dropped when resolving.
   */
  paletteOrder: string[];
  /** Whether the Lightness Planner's "Sort by lightness" view is active (vs. insertion order). */
  sortedByLightness: boolean;
  /** Color-vision-deficiency simulation applied over the whole app (Accessibility menu), 'none' by default. */
  colorBlindnessMode: ColorBlindnessMode;
  analysisSpace: AnalysisSpace;
  stepNamingMode: StepNamingMode;
  contrastFormula: 'wcag2'; // 'apca' arrives in phase 2
}

/** The background hex that should actually drive contrast math right now, per `project.backgroundMode`. */
export function activeBackground(project: Project): string {
  return project.backgroundMode === 'dark' && project.darkBackground ? project.darkBackground : project.background;
}

/**
 * Derived (never stored) per-color readout used by both charts.
 * Everything here is recomputed from `hex` + `background` + `analysisSpace`
 * whenever the project changes, so the store never gets out of sync with
 * the underlying color math.
 */
export interface ColorReadout {
  color: BrandColor;
  /** 0-100 lightness value in the currently selected analysis space. */
  lightness: number;
  /** WCAG 2 contrast ratio against the project's background, 1-21. */
  contrast: number;
  /** 3D coordinates in the currently selected analysis space. */
  coords3d: { x: number; y: number; z: number };
  /** Axis labels for the 3D plot, specific to the selected analysis space. */
  axisLabels: { x: string; y: string; z: string };
}

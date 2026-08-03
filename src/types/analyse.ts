/**
 * Analyse mode's own data shape - a user-entered list of already-existing
 * hex colors, grouped into named sets, kept separate from Create mode's
 * `Project`/`BrandColor` (types/color.ts) since it's a different workflow:
 * pasting in tokens someone already has, not building a new palette with
 * lightness/contrast machinery attached.
 */
export interface AnalyseSwatch {
  id: string;
  /** Optional label for the swatch - a hex value is the only thing actually required. */
  name: string;
  /** Empty string means "not entered yet" - only ever a normalized #rrggbb once the user provides one. */
  hex: string;
}

export interface AnalyseSet {
  id: string;
  name: string;
  swatches: AnalyseSwatch[];
}

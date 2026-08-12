/**
 * Parses genuine Figma variable exports - as opposed to
 * lib/color/paletteImport.ts's generic "any design-tokens-shaped JSON"
 * fallback, this module knows the actual shapes Figma (and its plugin
 * ecosystem) produce: raw RGBA floats instead of hex, and alias/reference
 * values that point at another variable instead of holding a literal color.
 * Three input shapes are recognized:
 *
 * 1. The Figma REST API's own export (`GET /v1/files/:key/variables/local`,
 *    or a plugin mirroring it 1:1) - `{ meta: { variableCollections,
 *    variables } }`, keyed by internal ids, colors as `{r,g,b,a}` floats
 *    (0-1), aliases as `{ type: "VARIABLE_ALIAS", id }`.
 * 2. A flat community-plugin export - a top-level array of
 *    `{ name, type, valuesByMode }`, colors typically already hex strings,
 *    aliases as `"{group.token}"` or `"$group.token"` strings.
 * 3. Sorti's own Figma Variables export (tokenExport.ts's
 *    `buildFigmaVariablesExport`) - `{ collections: [{ variables }] }`,
 *    single-mode, already-normalized hex strings. Routed through the same
 *    resolver as the other two (rather than trusted blindly) so a
 *    hand-edited or re-exported copy with an alias in it degrades the same
 *    way instead of importing garbage.
 *
 * Per-mode, not per-variable: a variable with multiple modes (e.g.
 * Light/Dark) is resolved mode-by-mode, and each mode that actually holds a
 * literal color is imported as its own token (name suffixed with the mode
 * when a variable has more than one mode) - a mode that's an alias is
 * skipped without attempting to resolve the chain, not silently coerced
 * into whichever mode happens to resolve.
 */

export interface ImportedFigmaToken {
  /** Full "/"-delimited path, e.g. "blue/500" or "blue/500 (Dark)" for a non-first mode - see module doc. */
  name: string;
  hex: string;
}

export interface SkippedFigmaAlias {
  name: string;
  /** Best-effort human-readable reference target, when one could be recovered (a variable name for REST-shape ids, or the raw reference text for string-style aliases). */
  target?: string;
}

export interface InvalidFigmaToken {
  name: string;
  reason: string;
}

export interface FigmaImportResult {
  imported: ImportedFigmaToken[];
  skippedAliases: SkippedFigmaAlias[];
  invalid: InvalidFigmaToken[];
}

const HEX_RE = /^#([0-9A-F]{3,8})$/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isColorType(type: unknown): boolean {
  return typeof type !== 'string' || type.toUpperCase() === 'COLOR';
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function toHexByte(n: number): string {
  return Math.round(clamp01(n) * 255)
    .toString(16)
    .padStart(2, '0');
}

/** `{r,g,b,a}` floats (0-1, `a` optional) -> "#rrggbb" or "#rrggbbaa" when alpha < 1 - Figma's own literal-color shape. */
function rgbaToHex(value: Record<string, unknown>): string | undefined {
  const { r, g, b, a } = value;
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number') return undefined;
  if (![r, g, b].every(Number.isFinite)) return undefined;
  const alpha = typeof a === 'number' && Number.isFinite(a) ? a : 1;
  const rgb = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  return alpha < 1 ? `${rgb}${toHexByte(alpha)}` : rgb;
}

/** Auto-prefixes a bare "3366CC" the same way the rest of the app does, then validates against the caller-specified hex shape. */
function normalizeLiteralHex(value: string): string | undefined {
  const trimmed = value.trim();
  const candidate = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  return HEX_RE.test(candidate) ? candidate : undefined;
}

type ResolvedModeValue =
  | { kind: 'hex'; hex: string }
  | { kind: 'alias'; target?: string }
  | { kind: 'invalid'; reason: string };

/** REST-shape alias: `{ type: "VARIABLE_ALIAS", id }`. Plugin-shape alias: a string wrapped in `{}`, or `$`-prefixed. Never resolved further - just identified and, where possible, given a friendly target label. */
function resolveAlias(value: unknown, idToName?: Map<string, string>): { target?: string } | undefined {
  if (isPlainObject(value) && value.type === 'VARIABLE_ALIAS') {
    const id = typeof value.id === 'string' ? value.id : undefined;
    return { target: id ? idToName?.get(id) ?? id : undefined };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const curly = /^\{(.+)\}$/.exec(trimmed);
    if (curly) return { target: curly[1] };
    if (trimmed.startsWith('$') && trimmed.length > 1) return { target: trimmed.slice(1) };
  }
  return undefined;
}

function resolveModeValue(value: unknown, idToName?: Map<string, string>): ResolvedModeValue {
  const alias = resolveAlias(value, idToName);
  if (alias) return { kind: 'alias', target: alias.target };

  if (typeof value === 'string') {
    const hex = normalizeLiteralHex(value);
    return hex ? { kind: 'hex', hex } : { kind: 'invalid', reason: `Unrecognized color value "${value}".` };
  }
  if (isPlainObject(value)) {
    const hex = rgbaToHex(value);
    return hex ? { kind: 'hex', hex } : { kind: 'invalid', reason: 'RGBA color value is missing or out of range.' };
  }
  return { kind: 'invalid', reason: 'Unrecognized color value shape.' };
}

/** Folds a mode label into a variable's last path segment (not the whole path) so downstream group/token splitting - "blue/500" -> group "blue", token "500" - still works once the suffix is added: "blue/500 (Dark)" -> group "blue", token "500 (Dark)". */
function withModeSuffix(variableName: string, modeLabel: string): string {
  const segments = variableName.split('/');
  segments[segments.length - 1] = `${segments[segments.length - 1]} (${modeLabel})`;
  return segments.join('/');
}

/** Applies `resolveModeValue` to every mode of one variable, pushing results into the shared result buckets. `modeLabels` is the modeId/modeName -> display-name map for this variable's collection (or `undefined` to use the raw key from `valuesByMode` as-is, e.g. the flat plugin shape where the key already is the mode name). */
function importVariableModes(
  name: string,
  valuesByMode: Record<string, unknown>,
  result: FigmaImportResult,
  options: { idToName?: Map<string, string>; modeLabels?: Map<string, string> } = {}
): void {
  const modeKeys = Object.keys(valuesByMode);
  const multiMode = modeKeys.length > 1;

  for (const modeKey of modeKeys) {
    const modeLabel = options.modeLabels?.get(modeKey) ?? modeKey;
    const tokenName = multiMode ? withModeSuffix(name, modeLabel) : name;
    const resolved = resolveModeValue(valuesByMode[modeKey], options.idToName);

    if (resolved.kind === 'hex') {
      result.imported.push({ name: tokenName, hex: resolved.hex });
    } else if (resolved.kind === 'alias') {
      result.skippedAliases.push({ name: tokenName, target: resolved.target });
    } else {
      result.invalid.push({ name: tokenName, reason: resolved.reason });
    }
  }
}

// ---------------------------------------------------------------------------
// Shape 1: Figma REST API export
// ---------------------------------------------------------------------------

interface FigmaRestVariable {
  name?: unknown;
  resolvedType?: unknown;
  variableCollectionId?: unknown;
  valuesByMode?: unknown;
}

interface FigmaRestExport {
  meta: {
    variableCollections?: Record<string, { modes?: { modeId: string; name: string }[] }>;
    variables: Record<string, FigmaRestVariable>;
  };
}

export function isFigmaRestExport(json: unknown): json is FigmaRestExport {
  if (!isPlainObject(json) || !isPlainObject(json.meta)) return false;
  return isPlainObject(json.meta.variables);
}

function importFromRestExport(json: FigmaRestExport): FigmaImportResult {
  const result: FigmaImportResult = { imported: [], skippedAliases: [], invalid: [] };
  const variables = json.meta.variables;
  const collections = json.meta.variableCollections ?? {};

  const idToName = new Map<string, string>();
  for (const [id, variable] of Object.entries(variables)) {
    if (typeof variable?.name === 'string') idToName.set(id, variable.name);
  }

  for (const variable of Object.values(variables)) {
    if (typeof variable?.name !== 'string' || !isPlainObject(variable.valuesByMode)) continue;
    if (!isColorType(variable.resolvedType)) continue;

    const collectionId = typeof variable.variableCollectionId === 'string' ? variable.variableCollectionId : undefined;
    const modes = collectionId ? collections[collectionId]?.modes : undefined;
    const modeLabels = new Map<string, string>((modes ?? []).map((m) => [m.modeId, m.name]));

    importVariableModes(variable.name, variable.valuesByMode, result, { idToName, modeLabels });
  }

  return result;
}

// ---------------------------------------------------------------------------
// Shape 2: flat community-plugin export
// ---------------------------------------------------------------------------

interface FigmaFlatVariable {
  name: string;
  type?: unknown;
  resolvedType?: unknown;
  valuesByMode: Record<string, unknown>;
}

export function isFigmaFlatArray(json: unknown): json is FigmaFlatVariable[] {
  return (
    Array.isArray(json) &&
    json.length > 0 &&
    json.every((item) => isPlainObject(item) && typeof item.name === 'string' && isPlainObject(item.valuesByMode))
  );
}

function importFromFlatArray(json: FigmaFlatVariable[]): FigmaImportResult {
  const result: FigmaImportResult = { imported: [], skippedAliases: [], invalid: [] };
  for (const variable of json) {
    if (!isColorType(variable.type ?? variable.resolvedType)) continue;
    importVariableModes(variable.name, variable.valuesByMode, result);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Shape 3: Sorti's own Figma Variables export (tokenExport.ts)
// ---------------------------------------------------------------------------

interface SortiFigmaVariable {
  name?: unknown;
  type?: unknown;
  valuesByMode?: unknown;
}

interface SortiFigmaExport {
  collections: { variables?: SortiFigmaVariable[] }[];
}

export function isSortiFigmaExport(json: unknown): json is SortiFigmaExport {
  return isPlainObject(json) && Array.isArray(json.collections);
}

function importFromSortiExport(json: SortiFigmaExport): FigmaImportResult {
  const result: FigmaImportResult = { imported: [], skippedAliases: [], invalid: [] };
  for (const collection of json.collections ?? []) {
    for (const variable of collection.variables ?? []) {
      if (typeof variable?.name !== 'string' || !isPlainObject(variable.valuesByMode)) continue;
      if (!isColorType(variable.type)) continue;
      importVariableModes(variable.name, variable.valuesByMode, result);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------

/** True if `json` matches any of the three Figma-shaped exports this module understands - lets the caller (paletteImport.ts) decide whether to route through this resolver or its own generic fallback. */
export function looksLikeFigmaVariablesExport(json: unknown): boolean {
  return isFigmaRestExport(json) || isSortiFigmaExport(json) || isFigmaFlatArray(json);
}

/**
 * Detects which of the three shapes `json` is and resolves every variable's
 * every mode into a literal hex, a skipped alias, or an invalid entry - see
 * the module doc above. Never throws on a single malformed variable; a bad
 * entry is recorded in `invalid` and the walk continues. Returns all-empty
 * buckets (not a thrown error) for input that isn't a recognized Figma
 * shape at all - check `looksLikeFigmaVariablesExport` first if you need to
 * distinguish "recognized but empty" from "not a Figma export".
 */
export function importFigmaVariablesJSON(json: unknown): FigmaImportResult {
  try {
    if (isFigmaRestExport(json)) return importFromRestExport(json);
    if (isSortiFigmaExport(json)) return importFromSortiExport(json);
    if (isFigmaFlatArray(json)) return importFromFlatArray(json);
  } catch {
    // Fall through to the empty result below - a single unexpectedly-shaped
    // file should never throw past this function (see doc comment).
  }
  return { imported: [], skippedAliases: [], invalid: [] };
}

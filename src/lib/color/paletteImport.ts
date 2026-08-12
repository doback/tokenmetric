import {
  importFigmaVariablesJSON,
  looksLikeFigmaVariablesExport,
  type FigmaImportResult,
} from './figmaVariablesImport';

export interface ImportedToken {
  hex: string;
  name?: string;
}

export interface ImportedGroup {
  name: string;
  tokens: ImportedToken[];
}

/** Everything a caller needs to both apply the import and tell the user what happened to it - `figmaSummary` is only present when `json` was recognized as a genuine Figma variables export (see figmaVariablesImport.ts), since the generic fallback below has no concept of aliases/invalid values to report on. */
export interface ParsedPaletteImport {
  groups: ImportedGroup[];
  figmaSummary?: Pick<FigmaImportResult, 'skippedAliases' | 'invalid'>;
}

/** Groups a flat list of resolved Figma tokens by each one's "/"-delimited path, same convention the rest of this file uses (e.g. "core/yellow/L77" -> group "core", token "yellow / L77"). */
function groupsFromFigmaTokens(tokens: FigmaImportResult['imported']): ImportedGroup[] {
  const groups: ImportedGroup[] = [];
  for (const token of tokens) {
    const segments = token.name.split('/').filter(Boolean);
    const groupName = segments[0] || 'Imported';
    const tokenName = segments.slice(1).join(' / ') || undefined;
    addToGroup(groups, groupName, { hex: token.hex, name: tokenName });
  }
  return groups;
}

/** A leaf color value: a bare hex string, or an object describing one (`hex`, `value`, or the W3C design-tokens `$value` key). */
function extractHex(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const v = value as Record<string, unknown>;
    if (typeof v.hex === 'string') return v.hex;
    if (typeof v.value === 'string') return v.value;
    if (typeof v.$value === 'string') return v.$value;
  }
  return undefined;
}

/** Recursively walks an arbitrary JSON node, collecting every leaf color it finds with a name built from the key path down to it (e.g. `{ yellow: { L77: "#DDBC12" } }` -> one token named "yellow / L77"). */
function flattenTokens(node: unknown, path: string[] = []): ImportedToken[] {
  const direct = extractHex(node);
  if (direct !== undefined) {
    return [{ hex: direct, name: path.length > 0 ? path.join(' / ') : undefined }];
  }
  if (Array.isArray(node)) {
    return node.flatMap((item, i) => flattenTokens(item, [...path, String(i + 1)]));
  }
  if (node && typeof node === 'object') {
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => flattenTokens(value, [...path, key]));
  }
  return [];
}

function addToGroup(groups: ImportedGroup[], name: string, token: ImportedToken): void {
  const existing = groups.find((g) => g.name === name);
  if (existing) existing.tokens.push(token);
  else groups.push({ name, tokens: [token] });
}

/** A top-level array: either Sorti's own Analyse-mode shape (`{ name, swatches: [...] }[]`, `tokens` also accepted as an alias for `swatches`) round-tripping back in, or a bare list of colors with no grouping - which lands in one catch-all "Imported" set. */
function fromArray(items: unknown[]): ImportedGroup[] {
  const groups: ImportedGroup[] = [];
  const loose: ImportedToken[] = [];

  for (const item of items) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const obj = item as Record<string, unknown>;
      const list = obj.swatches ?? obj.tokens;
      if (typeof obj.name === 'string' && Array.isArray(list)) {
        const tokens = list.flatMap((t) => flattenTokens(t));
        if (tokens.length > 0) groups.push({ name: obj.name, tokens });
        continue;
      }
    }
    loose.push(...flattenTokens(item));
  }

  if (loose.length > 0) groups.push({ name: 'Imported', tokens: loose });
  return groups;
}

/** A top-level object that isn't a Figma export - each key becomes a set (its value flattened into that set's tokens), except a key whose value is directly a color, which has no natural group of its own and lands in a catch-all "Imported" set instead. Handles nested design-token trees (Style Dictionary, Tailwind-style color configs, W3C design tokens) and flat "path/like/this": "#hex" dictionaries alike. */
function fromObject(obj: Record<string, unknown>): ImportedGroup[] {
  const groups: ImportedGroup[] = [];
  const loose: ImportedToken[] = [];

  for (const [key, value] of Object.entries(obj)) {
    const direct = extractHex(value);
    if (direct !== undefined) {
      if (key.includes('/')) {
        const segments = key.split('/').filter(Boolean);
        addToGroup(groups, segments[0], { hex: direct, name: segments.slice(1).join(' / ') || undefined });
      } else {
        loose.push({ hex: direct, name: key });
      }
      continue;
    }
    const tokens = flattenTokens(value);
    if (tokens.length > 0) groups.push({ name: key, tokens });
  }

  if (loose.length > 0) groups.push({ name: 'Imported', tokens: loose });
  return groups;
}

/**
 * Turns an uploaded JSON file's parsed contents into color scale groups
 * ready for `useAnalyseStore().createSet` (one call per group). A genuine
 * Figma variables export (the Figma REST API's own shape, a flat
 * community-plugin export, or Sorti's own Figma Variables export - see
 * figmaVariablesImport.ts) is routed through that dedicated resolver, which
 * understands RGBA color values and skips (rather than mis-imports) alias
 * variables that reference another variable instead of holding a literal
 * color. Anything else falls back to a generic tree walk that handles most
 * other "design tokens" JSON shapes in the wild - nested color objects,
 * W3C `$value` tokens, and flat path-keyed dictionaries alike. Malformed or
 * unrecognized hex values from the generic path are left as-is here and
 * filtered out later by `createSet` itself, same as pasting invalid text
 * into the manual "Add color scale" form.
 */
export function parseImportedPalette(json: unknown): ParsedPaletteImport {
  if (looksLikeFigmaVariablesExport(json)) {
    const result = importFigmaVariablesJSON(json);
    return {
      groups: groupsFromFigmaTokens(result.imported),
      figmaSummary: { skippedAliases: result.skippedAliases, invalid: result.invalid },
    };
  }
  if (Array.isArray(json)) return { groups: fromArray(json) };
  if (json && typeof json === 'object') return { groups: fromObject(json as Record<string, unknown>) };
  return { groups: [] };
}

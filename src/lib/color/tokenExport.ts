import type { BrandColor, Project, StepNamingMode } from '@/types/color';
import { activeBackground } from '@/types/color';
import { generateRampAtSteps } from './ramp';
import { contrastRatio, wcagLevelForText } from './contrast';
import { labLightness, stepIndexLabel } from './lightnessPlanner';
import { secondaryColorsToBrandColors } from './secondaryColors';

/**
 * One flat, format-agnostic token: a "/"-delimited path (e.g.
 * "core/yellow/L77") plus its hex value. Every export format below
 * (Figma Variables JSON, CSS custom properties, a JS token object) is just
 * a different way of serializing this same list, so the ramp-generation
 * logic - the part actually worth getting right - only happens once.
 */
export interface ColorToken {
  path: string;
  hex: string;
  description?: string;
}

export function slugify(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return slug || 'color';
}

/** Appends -2, -3, ... so two colors sharing a name don't collide into the same token path. */
function uniqueSlug(base: string, used: Set<string>): string {
  let slug = base;
  let i = 2;
  while (used.has(slug)) {
    slug = `${base}-${i}`;
    i += 1;
  }
  used.add(slug);
  return slug;
}

/**
 * One core color's full tonal scale as tokens, path-named `core/<slug>/100`
 * (index mode, positional - lightest is 100) or `core/<slug>/L<step>`
 * (value mode - the step's actual L*). The step nearest the color's own L*
 * uses its exact hex rather than the ramp's regenerated approximation,
 * matching what the Palette tab (LightnessContrastSteps.tsx) actually
 * renders. `description` always states the real L*, regardless of naming
 * mode, since that's useful context either way.
 */
function coreColorTokens(
  color: BrandColor,
  slug: string,
  steps: number[],
  background: string,
  namingMode: StepNamingMode
): ColorToken[] {
  const ramp = generateRampAtSteps(color.hex, steps);
  const originStep = Math.round(labLightness(color.hex));

  return steps.map((step, i) => {
    const isOrigin = step === originStep;
    const hex = isOrigin ? color.hex : ramp[i];
    const ratio = contrastRatio(hex, background);
    const level = wcagLevelForText(ratio);
    const stepName = namingMode === 'index' ? String(stepIndexLabel(i)) : `L${step}`;
    return {
      path: `core/${slug}/${stepName}`,
      hex,
      description: `${color.name} · L${step}${isOrigin ? ' (base color)' : ''} · ${ratio.toFixed(2)}:1 vs background (${level})`,
    };
  });
}

/**
 * Serializes the current project into a flat list of color tokens: every
 * core color's full tonal scale, every secondary color, and the light/dark
 * backgrounds. This is the single source every export format below reads
 * from.
 */
export function buildColorTokens(project: Project, steps: number[], namingMode: StepNamingMode): ColorToken[] {
  const background = activeBackground(project);
  const tokens: ColorToken[] = [];

  const usedCoreSlugs = new Set<string>();
  project.colors.forEach((color) => {
    const slug = uniqueSlug(slugify(color.name), usedCoreSlugs);
    tokens.push(...coreColorTokens(color, slug, steps, background, namingMode));
  });

  const usedSecondarySlugs = new Set<string>();
  secondaryColorsToBrandColors(project).forEach((color) => {
    const slug = uniqueSlug(slugify(color.name), usedSecondarySlugs);
    tokens.push({ path: `secondary/${slug}`, hex: color.hex });
  });

  tokens.push({ path: 'background/light', hex: project.background });
  if (project.darkBackground) {
    tokens.push({ path: 'background/dark', hex: project.darkBackground });
  }

  return tokens;
}

// ---------------------------------------------------------------------------
// Figma Variables API payload
// ---------------------------------------------------------------------------

export interface FigmaVariableDef {
  name: string;
  type: 'COLOR';
  /** Hex value per mode name, e.g. { Value: "#FF7A45" }. */
  valuesByMode: Record<string, string>;
  description?: string;
}

export interface FigmaCollectionDef {
  name: string;
  modes: string[];
  variables: FigmaVariableDef[];
}

export interface FigmaVariablesExport {
  collections: FigmaCollectionDef[];
}

/** Single mode for now - one hex per variable. Multi-mode (e.g. light/dark) can slot in later without changing the plugin's import logic. */
const MODE = 'Value';

/**
 * The JSON schema the companion Figma plugin (figma-plugin/) expects: one
 * "Sorti" collection, a single mode, variable names using "/" so Figma
 * groups them into folders.
 */
export function buildFigmaVariablesExport(tokens: ColorToken[]): FigmaVariablesExport {
  return {
    collections: [
      {
        name: 'Sorti',
        modes: [MODE],
        variables: tokens.map((t) => ({
          name: t.path,
          type: 'COLOR',
          valuesByMode: { [MODE]: t.hex },
          description: t.description,
        })),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// CSS custom properties
// ---------------------------------------------------------------------------

/** "core/yellow/L77" -> "--core-yellow-l77" */
function toCssVarName(path: string): string {
  return `--${path.toLowerCase().replace(/\//g, '-')}`;
}

/** A `:root { --core-yellow-l77: #DDBC12; }` stylesheet, one custom property per token. */
export function buildCssVariables(tokens: ColorToken[]): string {
  const lines = tokens.map((t) => {
    const comment = t.description ? ` /* ${t.description} */` : '';
    return `  ${toCssVarName(t.path)}: ${t.hex};${comment}`;
  });
  return `:root {\n${lines.join('\n')}\n}\n`;
}

// ---------------------------------------------------------------------------
// JS token object
// ---------------------------------------------------------------------------

type TokenTree = { [key: string]: string | TokenTree };

/** "core/yellow/L77" -> "#DDBC12" nested three levels deep under tree.core.yellow.L77. */
function setNested(tree: TokenTree, path: string, hex: string): void {
  const segments = path.split('/');
  let node = tree;
  segments.forEach((segment, i) => {
    if (i === segments.length - 1) {
      node[segment] = hex;
      return;
    }
    const next = node[segment];
    node[segment] = typeof next === 'object' && next !== null ? next : {};
    node = node[segment] as TokenTree;
  });
}

/**
 * A plain `export const colors = {...}` ES module - nested by "/" segment
 * (core.yellow.L77, secondary.accent, background.light), ready to import
 * directly into any JS/TS codebase (inline styles, charting libs, etc).
 * Framework-agnostic by design - not shaped as a Tailwind `theme.colors`
 * config, so no "Tailwind" claim in the export label above it.
 */
export function buildJsTokens(tokens: ColorToken[]): string {
  const tree: TokenTree = {};
  tokens.forEach((t) => setNested(tree, t.path, t.hex));
  return `export const colors = ${JSON.stringify(tree, null, 2)};\n`;
}

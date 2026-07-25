import { parse, formatHex } from 'culori';
import type { InputFormat } from '@/types/color';

/**
 * Parses whatever the user typed - "#FF7A45", "ff7a45", "rgb(255, 122, 69)",
 * "hsl(16, 100%, 64%)" - and returns a normalized #rrggbb hex string, or
 * null if culori couldn't make sense of it.
 *
 * culori's `parse` already understands hex/rgb/hsl/named-color strings, so
 * this is mostly a thin, well-typed wrapper plus hex auto-prefixing (so
 * users can type "ff7a45" without the "#").
 */
export function normalizeToHex(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const looksLikeBareHex = /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(trimmed);
  const candidate = looksLikeBareHex ? `#${trimmed}` : trimmed;

  const parsed = parse(candidate);
  if (!parsed) return null;

  return formatHex(parsed);
}

/**
 * Best-effort guess at which format the user typed, purely so the UI can
 * echo it back sensibly. Defaults to 'hex' since that's the most common case.
 */
export function detectInputFormat(rawInput: string): InputFormat {
  const trimmed = rawInput.trim().toLowerCase();
  if (trimmed.startsWith('rgb')) return 'rgb';
  if (trimmed.startsWith('hsl')) return 'hsl';
  return 'hex';
}

/** Generates a simple, collision-resistant-enough id for a new color. */
export function makeColorId(): string {
  return `color_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

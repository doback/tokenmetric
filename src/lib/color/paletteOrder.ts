import type { Project } from '@/types/color';

/**
 * Resolves `project.paletteOrder` into a complete ordering of every color id
 * currently in the project (core `colors` + `secondaryColors`, combined) -
 * falling back to core-colors-then-secondary-colors for any id never
 * explicitly ordered (new colors, or before the user has ever dragged
 * anything), and silently dropping ids for colors since removed.
 *
 * This is the single source of truth for color order: the sidebar (core
 * colors and secondary colors, each filtered from this to their own
 * section) and the Palette tab (which uses it as-is, core and secondary
 * freely interleaved) both derive their display order from it, so
 * dragging a color to reorder it in either place is reflected in the
 * other.
 */
export function resolvePaletteOrder(project: Project): string[] {
  const defaultOrder = [...project.colors.map((c) => c.id), ...project.secondaryColors.map((s) => s.id)];
  const validIds = new Set(defaultOrder);

  const resolved: string[] = [];
  const seen = new Set<string>();
  for (const id of project.paletteOrder) {
    if (!validIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    resolved.push(id);
  }
  for (const id of defaultOrder) {
    if (seen.has(id)) continue;
    seen.add(id);
    resolved.push(id);
  }
  return resolved;
}

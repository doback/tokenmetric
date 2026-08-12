import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AnalyseSet, AnalyseSwatch } from '@/types/analyse';
import { makeColorId, normalizeToHex } from '@/lib/color/parse';
import { DECORATIVE_PALETTE } from '@/lib/color/decorativePalette';

interface AnalyseStore {
  sets: AnalyseSet[];
  /** User can dismiss the duplicate-hex confirmation for good via a "Don't ask me again" checkbox. */
  suppressDuplicateWarning: boolean;
  /**
   * Undo/redo snapshots of `sets`, one entry per structural change (add/remove
   * set or swatch, a committed hex, seeding test data). Renames are excluded
   * on purpose - they fire on every keystroke, so snapshotting them would make
   * undo revert one character at a time instead of one edit. Not persisted:
   * only `sets`/`suppressDuplicateWarning` survive a reload (see `partialize`).
   */
  history: AnalyseSet[][];
  future: AnalyseSet[][];

  /** Creates a set with the given name and one swatch per valid entry in `tokenInputs` (invalid hexes are silently skipped, an omitted/blank `name` leaves the swatch unnamed) - a single undo step covers the whole thing, unlike building it up via addSet/addSwatch/updateSwatchHex one at a time. */
  createSet: (name: string, tokenInputs: { hex: string; name?: string }[]) => string;
  removeSet: (setId: string) => void;
  renameSet: (setId: string, name: string) => void;
  /** Repositions the set with id `id` to sit at `toId`'s current index - drag-to-reorder, shared by the Palette and Lightness tabs (both just render `sets` in this order, so a reorder made in either shows up in the other). */
  moveSet: (id: string, toId: string) => void;

  addSwatch: (setId: string) => string;
  removeSwatch: (setId: string, swatchId: string) => void;
  renameSwatch: (setId: string, swatchId: string, name: string) => void;
  /** Blank input clears the swatch back to "not entered yet" (not an error) - only unparseable non-blank input errors. */
  updateSwatchHex: (setId: string, swatchId: string, rawInput: string) => { ok: true } | { ok: false; error: string };
  setSuppressDuplicateWarning: (value: boolean) => void;
  /** Dev/testing helper: appends the real Solids palette (12 families x 10 shades) as one set per family, for exercising the table with realistic data. */
  seedTestData: () => void;
  clearAll: () => void;
  undo: () => void;
  redo: () => void;
}

/**
 * Analyse mode's persistence, separate from useProjectStore (Create mode) -
 * same zustand+persist shape and hex-validation convention, just a
 * different, simpler data model (see types/analyse.ts).
 */
export const useAnalyseStore = create<AnalyseStore>()(
  persist(
    (set, get) => {
      // Snapshots the current `sets` onto the undo stack and clears any redo
      // history - call this immediately before applying a structural change.
      function pushHistory() {
        set((state) => ({ history: [...state.history, state.sets], future: [] }));
      }

      return {
        sets: [],
        suppressDuplicateWarning: false,
        history: [],
        future: [],

        setSuppressDuplicateWarning: (value) => set({ suppressDuplicateWarning: value }),

        createSet: (name, tokenInputs) => {
          pushHistory();
          const swatches: AnalyseSwatch[] = tokenInputs
            .map((t) => ({ hex: normalizeToHex(t.hex.trim()), name: t.name?.trim() ?? '' }))
            .filter((t): t is { hex: string; name: string } => t.hex !== null)
            .map((t) => ({ id: makeColorId(), name: t.name, hex: t.hex }));
          const id = makeColorId();
          const newSet: AnalyseSet = { id, name, swatches };
          set((state) => ({ sets: [...state.sets, newSet] }));
          return id;
        },

        removeSet: (setId) => {
          pushHistory();
          set((state) => ({ sets: state.sets.filter((s) => s.id !== setId) }));
        },

        renameSet: (setId, name) => {
          set((state) => ({
            sets: state.sets.map((s) => (s.id === setId ? { ...s, name } : s)),
          }));
        },

        moveSet: (id, toId) => {
          const { sets } = get();
          const fromIndex = sets.findIndex((s) => s.id === id);
          const toIndex = sets.findIndex((s) => s.id === toId);
          if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

          pushHistory();
          set((state) => {
            const next = [...state.sets];
            const [moved] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, moved);
            return { sets: next };
          });
        },

        addSwatch: (setId) => {
          pushHistory();
          const swatch: AnalyseSwatch = { id: makeColorId(), name: '', hex: '' };
          set((state) => ({
            sets: state.sets.map((s) => (s.id === setId ? { ...s, swatches: [...s.swatches, swatch] } : s)),
          }));
          return swatch.id;
        },

        removeSwatch: (setId, swatchId) => {
          pushHistory();
          set((state) => ({
            sets: state.sets.map((s) =>
              s.id === setId ? { ...s, swatches: s.swatches.filter((sw) => sw.id !== swatchId) } : s
            ),
          }));
        },

        renameSwatch: (setId, swatchId, name) => {
          set((state) => ({
            sets: state.sets.map((s) =>
              s.id === setId
                ? { ...s, swatches: s.swatches.map((sw) => (sw.id === swatchId ? { ...sw, name } : sw)) }
                : s
            ),
          }));
        },

        updateSwatchHex: (setId, swatchId, rawInput) => {
          const trimmed = rawInput.trim();
          let hex = '';
          if (trimmed) {
            const parsed = normalizeToHex(trimmed);
            if (!parsed) return { ok: false, error: `Couldn't parse "${rawInput}" as a color.` };
            hex = parsed;
          }

          pushHistory();
          set((state) => ({
            sets: state.sets.map((s) =>
              s.id === setId
                ? { ...s, swatches: s.swatches.map((sw) => (sw.id === swatchId ? { ...sw, hex } : sw)) }
                : s
            ),
          }));
          return { ok: true };
        },

        seedTestData: () => {
          pushHistory();
          const newSets: AnalyseSet[] = DECORATIVE_PALETTE.map((fam) => ({
            id: makeColorId(),
            name: fam.name,
            swatches: fam.shades.map((shade) => ({
              id: makeColorId(),
              name: shade.label,
              hex: shade.hex,
            })),
          }));
          set((state) => ({ sets: [...state.sets, ...newSets] }));
        },

        clearAll: () => {
          pushHistory();
          set({ sets: [] });
        },

        undo: () => {
          const { history, sets, future } = get();
          if (history.length === 0) return;
          set({
            sets: history[history.length - 1],
            history: history.slice(0, -1),
            future: [...future, sets],
          });
        },

        redo: () => {
          const { future, sets, history } = get();
          if (future.length === 0) return;
          set({
            sets: future[future.length - 1],
            future: future.slice(0, -1),
            history: [...history, sets],
          });
        },
      };
    },
    {
      name: 'sorti/analyse',
      partialize: (state) => ({ sets: state.sets, suppressDuplicateWarning: state.suppressDuplicateWarning }),
    }
  )
);

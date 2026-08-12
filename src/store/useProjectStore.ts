import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AnalysisSpace,
  BrandColor,
  ColorBlindnessMode,
  PlannerCandidate,
  Project,
  SecondaryAnchor,
  SecondaryColor,
  StepNamingMode,
} from '@/types/color';
import { sampleProject } from '@/data/sampleProject';
import { detectInputFormat, makeColorId, normalizeToHex } from '@/lib/color/parse';
import { anchorOptions } from '@/lib/color/secondaryColors';
import { resolvePaletteOrder } from '@/lib/color/paletteOrder';

/** Unanchors any secondary color pointing at a now-deleted source, rather than deleting it (see types/color.ts's SecondaryColor doc). */
function unanchorSecondaryColors(
  secondaryColors: SecondaryColor[],
  source: SecondaryAnchor['source'],
  removedIds: Set<string>
): SecondaryColor[] {
  if (removedIds.size === 0) return secondaryColors;
  return secondaryColors.map((s) =>
    s.anchor && s.anchor.source === source && removedIds.has(s.anchor.refId) ? { ...s, anchor: null } : s
  );
}

interface AddSecondaryColorInput {
  name?: string;
  hue: number;
  chroma: number;
  anchor: SecondaryAnchor;
}

interface ProjectStore {
  project: Project;

  addColor: (rawInput: string, name?: string) => { ok: true } | { ok: false; error: string };
  updateColorName: (id: string, name: string) => void;
  updateColorValue: (id: string, rawInput: string) => { ok: true } | { ok: false; error: string };
  removeColor: (id: string) => void;
  moveColor: (id: string, toId: string) => void;

  addSecondaryColor: (input: AddSecondaryColorInput) => { ok: true } | { ok: false; error: string };
  removeSecondaryColor: (id: string) => void;
  updateSecondaryColor: (id: string, updates: Partial<Pick<SecondaryColor, 'hue' | 'chroma' | 'anchor'>>) => void;

  setBackground: (rawInput: string) => { ok: true } | { ok: false; error: string };
  setDarkBackground: (rawInput: string) => { ok: true } | { ok: false; error: string };
  setBackgroundMode: (mode: 'light' | 'dark') => void;
  setAnalysisSpace: (space: AnalysisSpace) => void;
  setStepNamingMode: (mode: StepNamingMode) => void;
  setProjectName: (name: string) => void;
  setCandidates: (next: PlannerCandidate[]) => void;
  setSortedByLightness: (value: boolean) => void;
  setColorBlindnessMode: (mode: ColorBlindnessMode) => void;

  resetToSample: () => void;
}

/**
 * All persistence lives behind this one hook. If you later swap
 * localStorage for a real backend, the `persist` middleware below is the
 * only thing that changes - every component just keeps calling
 * useProjectStore() as normal.
 */
export const useProjectStore = create<ProjectStore>()(
  persist(
    (set, get) => ({
      project: sampleProject,

      addColor: (rawInput, name) => {
        const hex = normalizeToHex(rawInput);
        if (!hex) return { ok: false, error: `Couldn't parse "${rawInput}" as a color.` };

        const newColor: BrandColor = {
          id: makeColorId(),
          name: name?.trim() || `Color ${get().project.colors.length + 1}`,
          hex,
          inputFormat: detectInputFormat(rawInput),
          rawInput,
        };

        set((state) => ({
          project: { ...state.project, colors: [...state.project.colors, newColor] },
        }));
        return { ok: true };
      },

      updateColorName: (id, name) => {
        set((state) => ({
          project: {
            ...state.project,
            colors: state.project.colors.map((c) => (c.id === id ? { ...c, name } : c)),
          },
        }));
      },

      updateColorValue: (id, rawInput) => {
        const hex = normalizeToHex(rawInput);
        if (!hex) return { ok: false, error: `Couldn't parse "${rawInput}" as a color.` };

        set((state) => ({
          project: {
            ...state.project,
            colors: state.project.colors.map((c) =>
              c.id === id ? { ...c, hex, inputFormat: detectInputFormat(rawInput), rawInput } : c
            ),
          },
        }));
        return { ok: true };
      },

      removeColor: (id) => {
        set((state) => ({
          project: {
            ...state.project,
            colors: state.project.colors.filter((c) => c.id !== id),
            secondaryColors: unanchorSecondaryColors(state.project.secondaryColors, 'color', new Set([id])),
          },
        }));
      },

      /**
       * Repositions the color (or secondary color) with id `id` to sit at
       * `toId`'s current index - drag-to-reorder, shared by the sidebar
       * (core colors only) and the Palette tab (core + secondary, freely
       * interleaved). Operates on `project.paletteOrder`, the single order
       * both views derive from (see lib/color/paletteOrder.ts), so a
       * reorder made in either place shows up in the other.
       */
      moveColor: (id, toId) => {
        set((state) => {
          const order = resolvePaletteOrder(state.project);
          const fromIndex = order.indexOf(id);
          const toIndex = order.indexOf(toId);
          if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return state;

          const next = [...order];
          const [moved] = next.splice(fromIndex, 1);
          next.splice(toIndex, 0, moved);
          return { project: { ...state.project, paletteOrder: next } };
        });
      },

      setBackground: (rawInput) => {
        const hex = normalizeToHex(rawInput);
        if (!hex) return { ok: false, error: `Couldn't parse "${rawInput}" as a color.` };
        set((state) => ({ project: { ...state.project, background: hex } }));
        return { ok: true };
      },

      setDarkBackground: (rawInput) => {
        const hex = normalizeToHex(rawInput);
        if (!hex) return { ok: false, error: `Couldn't parse "${rawInput}" as a color.` };
        set((state) => ({ project: { ...state.project, darkBackground: hex } }));
        return { ok: true };
      },

      setBackgroundMode: (mode) => {
        set((state) => {
          // Can't be in dark mode without a dark background to use.
          if (mode === 'dark' && !state.project.darkBackground) return state;
          return { project: { ...state.project, backgroundMode: mode } };
        });
      },

      setAnalysisSpace: (space) => {
        set((state) => ({ project: { ...state.project, analysisSpace: space } }));
      },

      setStepNamingMode: (mode) => {
        set((state) => ({ project: { ...state.project, stepNamingMode: mode } }));
      },

      setProjectName: (name) => {
        set((state) => ({ project: { ...state.project, name } }));
      },

      setCandidates: (next) => {
        set((state) => {
          const nextIds = new Set(next.map((c) => c.id));
          const removedIds = new Set(
            state.project.candidates.filter((c) => !nextIds.has(c.id)).map((c) => c.id)
          );
          return {
            project: {
              ...state.project,
              candidates: next,
              secondaryColors: unanchorSecondaryColors(state.project.secondaryColors, 'candidate', removedIds),
            },
          };
        });
      },

      addSecondaryColor: (input) => {
        const options = anchorOptions(get().project);
        if (options.length === 0) {
          return { ok: false, error: 'Add a core color (or a planner candidate) first.' };
        }

        const secondary: SecondaryColor = {
          id: makeColorId(),
          name: input.name?.trim() || `Secondary ${get().project.secondaryColors.length + 1}`,
          hue: input.hue,
          chroma: input.chroma,
          anchor: input.anchor,
        };

        set((state) => ({
          project: { ...state.project, secondaryColors: [...state.project.secondaryColors, secondary] },
        }));
        return { ok: true };
      },

      removeSecondaryColor: (id) => {
        set((state) => ({
          project: {
            ...state.project,
            secondaryColors: state.project.secondaryColors.filter((s) => s.id !== id),
          },
        }));
      },

      updateSecondaryColor: (id, updates) => {
        set((state) => ({
          project: {
            ...state.project,
            secondaryColors: state.project.secondaryColors.map((s) => (s.id === id ? { ...s, ...updates } : s)),
          },
        }));
      },

      setSortedByLightness: (value) => {
        set((state) => ({ project: { ...state.project, sortedByLightness: value } }));
      },

      setColorBlindnessMode: (mode) => {
        set((state) => ({ project: { ...state.project, colorBlindnessMode: mode } }));
      },

      resetToSample: () => set({ project: sampleProject }),
    }),
    {
      name: 'sorti/project',
      // Default `persist` merge only shallow-merges top-level store keys, so
      // a `project` blob saved before a schema change (missing e.g.
      // `candidates` or `backgroundMode`) would otherwise silently replace
      // the whole `project` default rather than filling in just the new
      // fields - backfill from the fresh default instead of trusting the
      // persisted shape completely.
      merge: (persistedState, currentState) => {
        const persistedProject = (persistedState as Partial<ProjectStore> | undefined)?.project;
        const mergedProject = { ...currentState.project, ...persistedProject };
        return {
          ...currentState,
          ...(persistedState as object),
          // secondaryColors used to hang off a "family" (hue/chroma lived
          // there, not on the color); drop any entries still in that shape
          // rather than rendering them with a missing hue/name.
          project: {
            ...mergedProject,
            secondaryColors: mergedProject.secondaryColors.filter(
              (s) => typeof s.hue === 'number' && typeof s.chroma === 'number' && typeof s.name === 'string'
            ),
          },
        };
      },
    }
  )
);

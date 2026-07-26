import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AnalysisSpace, BrandColor, ColorBlindnessMode, PlannerCandidate, Project } from '@/types/color';
import { sampleProject } from '@/data/sampleProject';
import { detectInputFormat, makeColorId, normalizeToHex } from '@/lib/color/parse';

interface ProjectStore {
  project: Project;

  addColor: (rawInput: string, name?: string) => { ok: true } | { ok: false; error: string };
  updateColorName: (id: string, name: string) => void;
  updateColorValue: (id: string, rawInput: string) => { ok: true } | { ok: false; error: string };
  removeColor: (id: string) => void;
  moveColor: (id: string, toId: string) => void;

  setBackground: (rawInput: string) => { ok: true } | { ok: false; error: string };
  setDarkBackground: (rawInput: string) => { ok: true } | { ok: false; error: string };
  setBackgroundMode: (mode: 'light' | 'dark') => void;
  setAnalysisSpace: (space: AnalysisSpace) => void;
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
          project: { ...state.project, colors: state.project.colors.filter((c) => c.id !== id) },
        }));
      },

      /** Repositions the color with id `id` to sit at `toId`'s current index (drag-to-reorder in the sidebar palette). */
      moveColor: (id, toId) => {
        set((state) => {
          const colors = state.project.colors;
          const fromIndex = colors.findIndex((c) => c.id === id);
          const toIndex = colors.findIndex((c) => c.id === toId);
          if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return state;

          const next = [...colors];
          const [moved] = next.splice(fromIndex, 1);
          next.splice(toIndex, 0, moved);
          return { project: { ...state.project, colors: next } };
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

      setProjectName: (name) => {
        set((state) => ({ project: { ...state.project, name } }));
      },

      setCandidates: (next) => {
        set((state) => ({ project: { ...state.project, candidates: next } }));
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
      name: 'brand-color-lab/project',
      // Default `persist` merge only shallow-merges top-level store keys, so
      // a `project` blob saved before a schema change (missing e.g.
      // `candidates` or `backgroundMode`) would otherwise silently replace
      // the whole `project` default rather than filling in just the new
      // fields - backfill from the fresh default instead of trusting the
      // persisted shape completely.
      merge: (persistedState, currentState) => {
        const persistedProject = (persistedState as Partial<ProjectStore> | undefined)?.project;
        return {
          ...currentState,
          ...(persistedState as object),
          project: { ...currentState.project, ...persistedProject },
        };
      },
    }
  )
);

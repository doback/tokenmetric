import { useMemo, useState } from 'react';
import { useProjectStore } from '@/store/useProjectStore';
import { activeBackground } from '@/types/color';
import { buildReadout } from '@/lib/color/analysisSpace';
import { derivedPaletteSteps } from '@/lib/color/lightnessPlanner';
import { PaletteBanner } from '@/components/PaletteBanner';
import { BackgroundSelector } from '@/components/BackgroundSelector';
import { AnalysisSpaceSelector, SPACE_LABELS } from '@/components/AnalysisSpaceSelector';
import { LightnessContrastSteps } from '@/components/charts/LightnessContrastSteps';
import { LightnessPlanner, type PlannerCandidate } from '@/components/charts/LightnessPlanner';
import { Cam02UcsPlot } from '@/components/charts/Cam02UcsPlot';
import { DevNumberBadge } from '@/components/DevNumberBadge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function AppShell() {
  const project = useProjectStore((s) => s.project);
  // Whichever of light/dark mode is currently selected - the single value
  // that actually drives contrast math everywhere below (lib/types/color.ts).
  const background = activeBackground(project);
  // Deliberately kept in `project.colors`' own order (not lightness-sorted)
  // so the sidebar palette reflects the user's own drag-to-reorder order.
  const readouts = useMemo(
    () => project.colors.map((color) => buildReadout(color, project)),
    [project]
  );

  // Lifted out of LightnessPlanner so the Palette table below can derive
  // its ramp steps from the same what-if candidates. `history` holds prior
  // candidate lists (add/remove/optimise/clear all push onto it) so Undo
  // can step backward - it only ever touches this local candidates list,
  // never `project.colors`, so undo can't remove a real brand color.
  const [candidateState, setCandidateState] = useState<{
    current: PlannerCandidate[];
    history: PlannerCandidate[][];
  }>({ current: [], history: [] });

  function setCandidates(next: PlannerCandidate[]) {
    setCandidateState((s) => ({ current: next, history: [...s.history, s.current] }));
  }

  function undoCandidates() {
    setCandidateState((s) => {
      if (s.history.length === 0) return s;
      return { current: s.history[s.history.length - 1], history: s.history.slice(0, -1) };
    });
  }

  const candidates = candidateState.current;
  const paletteSteps = useMemo(
    () => derivedPaletteSteps(project.colors.map((c) => c.hex), candidates.map((c) => c.lightness)),
    [project.colors, candidates]
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas">
      <header className="flex-shrink-0 border-b border-border px-6 py-4">
        <h1 className="text-sm font-semibold tracking-wide text-ink">Brand Color Lab</h1>
        <p className="text-2xs text-ink-faint">
          Lightness / contrast analysis + {SPACE_LABELS[project.analysisSpace]} 3D plot
        </p>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[320px_minmax(0,1fr)] gap-6 p-6">
        <aside className="flex h-full min-h-0 flex-col">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface">
            <PaletteBanner readouts={readouts} />

            <div className="relative flex-shrink-0 border-t border-border p-4">
              <DevNumberBadge n={2} />
              <BackgroundSelector />
            </div>
          </div>
        </aside>

        <main className="flex h-full min-h-0 min-w-0 flex-col">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border bg-surface p-4">
            <DevNumberBadge n={3} />
            <Tabs defaultValue="planner" className="flex min-h-0 min-w-0 flex-1 flex-col">
              <TabsList variant="line" className="justify-start gap-10 self-start">
                <TabsTrigger value="planner" className="flex-none px-0">
                  Lightness planner
                </TabsTrigger>
                <TabsTrigger value="palette" className="flex-none px-0">
                  Palette
                </TabsTrigger>
                <TabsTrigger value="3d" className="flex-none px-0">
                  3D color space
                </TabsTrigger>
              </TabsList>

              <TabsContent value="planner" className="mt-4 flex min-h-0 flex-col overflow-y-auto">
                <div className="mb-2 flex items-center justify-end gap-2">
                  <button
                    onClick={undoCandidates}
                    disabled={candidateState.history.length === 0}
                    title="Undo the last added/removed lightness - never removes a core brand color"
                    className="rounded border border-border-strong px-2 py-1 text-2xs font-medium text-ink transition hover:border-accent hover:text-accent disabled:pointer-events-none disabled:opacity-40"
                  >
                    Undo
                  </button>
                  {candidates.length > 0 && (
                    <button
                      onClick={() => setCandidates([])}
                      className="text-2xs text-ink-faint transition hover:text-warn"
                    >
                      Clear candidates
                    </button>
                  )}
                </div>
                <LightnessPlanner
                  colors={project.colors}
                  background={background}
                  candidates={candidates}
                  onCandidatesChange={setCandidates}
                />
              </TabsContent>

              <TabsContent value="palette" className="mt-4 flex min-h-0 min-w-0 flex-col overflow-y-auto">
                <LightnessContrastSteps colors={project.colors} background={background} steps={paletteSteps} />
              </TabsContent>

              <TabsContent value="3d" className="mt-4 flex min-h-0 flex-col overflow-y-auto">
                <div className="mb-2 flex flex-shrink-0 items-center justify-end">
                  <AnalysisSpaceSelector compact />
                </div>
                <Cam02UcsPlot
                  colors={project.colors}
                  analysisSpace={project.analysisSpace}
                  steps={paletteSteps}
                />
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>
    </div>
  );
}

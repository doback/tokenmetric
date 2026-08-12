import { useMemo, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { useProjectStore } from '@/store/useProjectStore';
import { activeBackground, type PlannerCandidate } from '@/types/color';
import { buildReadout } from '@/lib/color/analysisSpace';
import { derivedPaletteSteps } from '@/lib/color/lightnessPlanner';
import { resolvePaletteOrder } from '@/lib/color/paletteOrder';
import { secondaryColorsToBrandColors } from '@/lib/color/secondaryColors';
import { buildColorTokens, buildCssVariables, buildFigmaVariablesExport, buildJsTokens } from '@/lib/color/tokenExport';
import { colorBlindnessFilterStyle } from '@/lib/colorBlindness';
import { downloadJson, downloadText } from '@/lib/download';
import { PaletteBanner } from '@/components/PaletteBanner';
import { AnalyseWorkspace } from '@/components/layout/AnalyseWorkspace';
import { BackgroundSelector } from '@/components/BackgroundSelector';
import { AccessibilityMenu } from '@/components/AccessibilityMenu';
import { ColorBlindnessFilters } from '@/components/ColorBlindnessFilters';
import { AnalysisSpaceSelector } from '@/components/AnalysisSpaceSelector';
import { LightnessContrastSteps } from '@/components/charts/LightnessContrastSteps';
import { LightnessPlanner } from '@/components/charts/LightnessPlanner';
import { Cam02UcsPlot } from '@/components/charts/Cam02UcsPlot';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type ExportFormat = 'figma' | 'css' | 'js';

const EXPORT_OPTIONS: { format: ExportFormat; label: string }[] = [
  { format: 'figma', label: 'Figma Variables (JSON)' },
  { format: 'css', label: 'CSS Variables' },
  { format: 'js', label: 'JS Tokens' },
];

export function AppShell() {
  const [appMode, setAppMode] = useState<'create' | 'analyse'>('create');

  const project = useProjectStore((s) => s.project);
  const setCandidatesInStore = useProjectStore((s) => s.setCandidates);
  const moveColor = useProjectStore((s) => s.moveColor);
  // Whichever of light/dark mode is currently selected - the single value
  // that actually drives contrast math everywhere below (lib/types/color.ts).
  const background = activeBackground(project);
  // Secondary colors (hue/chroma + a lightness inherited live from a core
  // color or planner candidate, see lib/color/secondaryColors.ts) are
  // projected into plain BrandColors here so the Palette / 3D tabs below -
  // which only ever consume BrandColor[] - pick them up with no changes of
  // their own. The Lightness Planner is deliberately excluded: a secondary
  // color's L* always exactly matches its anchor's, so plotting it there
  // would just be a duplicate point on a step the user can't independently
  // adjust anyway.
  const secondaryBrandColors = useMemo(() => secondaryColorsToBrandColors(project), [project]);
  // The single order both the sidebar and the tabs below derive their
  // display order from (see lib/color/paletteOrder.ts) - core and secondary
  // colors freely interleaved, since only the sidebar cares about keeping
  // them in two separate sections (it filters this down per-section itself).
  const orderedIds = useMemo(() => resolvePaletteOrder(project), [project]);

  const allColors = useMemo(() => {
    const byId = new Map([...project.colors, ...secondaryBrandColors].map((c) => [c.id, c]));
    return orderedIds.map((id) => byId.get(id)).filter((c): c is (typeof project.colors)[number] => !!c);
  }, [orderedIds, project.colors, secondaryBrandColors]);

  // Core-only, in the same shared order - PaletteBanner renders secondary
  // colors itself (from the store directly, filtered to its own order), so
  // they aren't duplicated here.
  const readouts = useMemo(() => {
    const coreIds = new Set(project.colors.map((c) => c.id));
    const byId = new Map(project.colors.map((c) => [c.id, c]));
    return orderedIds
      .filter((id) => coreIds.has(id))
      .map((id) => buildReadout(byId.get(id)!, project));
  }, [orderedIds, project]);

  // The candidates themselves live in the persisted store (project.candidates)
  // so they survive a refresh. `history`/`future` stay local/ephemeral -
  // they're just the Undo/Redo stacks (add/remove/optimise/clear all push
  // onto history and clear future), and only ever touch this candidates
  // list, never `project.colors`, so undo/redo can't touch a real brand color.
  const candidates = project.candidates;
  const [history, setHistory] = useState<PlannerCandidate[][]>([]);
  const [future, setFuture] = useState<PlannerCandidate[][]>([]);

  function setCandidates(next: PlannerCandidate[]) {
    setHistory((h) => [...h, candidates]);
    setFuture([]);
    setCandidatesInStore(next);
  }

  function undoCandidates() {
    if (history.length === 0) return;
    setFuture((f) => [...f, candidates]);
    setCandidatesInStore(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  }

  function redoCandidates() {
    if (future.length === 0) return;
    setHistory((h) => [...h, candidates]);
    setCandidatesInStore(future[future.length - 1]);
    setFuture(future.slice(0, -1));
  }

  const paletteSteps = useMemo(
    () => derivedPaletteSteps(project.colors.map((c) => c.hex), candidates.map((c) => c.lightness)),
    [project.colors, candidates]
  );

  function handleExport(format: ExportFormat) {
    const tokens = buildColorTokens(project, paletteSteps, project.stepNamingMode);
    if (format === 'figma') {
      downloadJson('sorti-palette.json', buildFigmaVariablesExport(tokens));
    } else if (format === 'css') {
      downloadText('sorti-palette.css', buildCssVariables(tokens), 'text/css');
    } else {
      downloadText('sorti-palette.js', buildJsTokens(tokens), 'text/javascript');
    }
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas">
      <ColorBlindnessFilters />

      <header className="relative flex flex-shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <div>
          <h1 className="text-sm font-semibold tracking-wide text-ink">Sorti</h1>
          <p className="text-2xs text-ink-faint">
            Generate accessible, production-ready design tokens from your brand colours in seconds
          </p>
        </div>
        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 rounded-md border border-border-strong p-0.5">
          <button
            type="button"
            onClick={() => setAppMode('create')}
            className={`rounded-sm px-3 py-1 text-2xs font-medium transition ${
              appMode === 'create' ? 'bg-surface-raised text-ink' : 'text-ink-faint hover:text-ink'
            }`}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setAppMode('analyse')}
            className={`rounded-sm px-3 py-1 text-2xs font-medium transition ${
              appMode === 'analyse' ? 'bg-surface-raised text-ink' : 'text-ink-faint hover:text-ink'
            }`}
          >
            Analyse
          </button>
        </div>
        <div className="flex items-center gap-2">
          {appMode === 'create' && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Download className="size-4" />
                  Export
                  <ChevronDown className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {EXPORT_OPTIONS.map((option) => (
                  <DropdownMenuItem key={option.format} onSelect={() => handleExport(option.format)}>
                    {option.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <AccessibilityMenu />
        </div>
      </header>

      {appMode === 'create' ? (
      <div
        className="grid min-h-0 flex-1 grid-cols-[260px_minmax(0,1fr)] gap-6 p-6"
        style={{ filter: colorBlindnessFilterStyle(project.colorBlindnessMode) }}
      >
        <aside className="flex h-full min-h-0 flex-col">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface">
            <PaletteBanner readouts={readouts} />

            <div className="flex-shrink-0 border-t border-border p-4">
              <BackgroundSelector />
            </div>
          </div>
        </aside>

        <main className="flex h-full min-h-0 min-w-0 flex-col">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border bg-surface p-4">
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
                <LightnessPlanner
                  colors={project.colors}
                  background={background}
                  candidates={candidates}
                  onCandidatesChange={setCandidates}
                  canUndo={history.length > 0}
                  onUndo={undoCandidates}
                  canRedo={future.length > 0}
                  onRedo={redoCandidates}
                />
              </TabsContent>

              <TabsContent value="palette" className="mt-4 flex min-h-0 min-w-0 flex-col overflow-y-auto">
                <LightnessContrastSteps
                  colors={allColors}
                  background={background}
                  steps={paletteSteps}
                  namingMode={project.stepNamingMode}
                  onReorder={moveColor}
                />
              </TabsContent>

              <TabsContent value="3d" className="mt-4 flex min-h-0 flex-col overflow-y-auto">
                <div className="mb-2 flex flex-shrink-0 items-center justify-end">
                  <AnalysisSpaceSelector compact />
                </div>
                <Cam02UcsPlot
                  colors={allColors}
                  analysisSpace={project.analysisSpace}
                  steps={paletteSteps}
                />
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto p-6"
          style={{ filter: colorBlindnessFilterStyle(project.colorBlindnessMode) }}
        >
          <AnalyseWorkspace />
        </div>
      )}
    </div>
  );
}

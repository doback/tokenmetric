import { useAnalyseStore } from '@/store/useAnalyseStore';
import { AnalysePaletteTable, ConfirmDeleteDialog } from '@/components/AnalysePaletteTable';
import { AnalyseLightnessChart } from '@/components/AnalyseLightnessChart';
import { AnalyseColorSpacePlot } from '@/components/AnalyseColorSpacePlot';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/**
 * Analyse mode: bring in colors/tokens you already have (rather than
 * building a new palette) and, eventually, get an analysis of them.
 * Palette (AnalysePaletteTable.tsx) is the data-entry surface; Lightness
 * (AnalyseLightnessChart.tsx) and 3D color space (AnalyseColorSpacePlot.tsx)
 * read that same data back out as charts - the Tabs shell can take more
 * tabs later without a redesign.
 */
export function AnalyseWorkspace() {
  const sets = useAnalyseStore((s) => s.sets);
  const seedTestData = useAnalyseStore((s) => s.seedTestData);
  const clearAll = useAnalyseStore((s) => s.clearAll);
  const undo = useAnalyseStore((s) => s.undo);
  const redo = useAnalyseStore((s) => s.redo);
  const canUndo = useAnalyseStore((s) => s.history.length > 0);
  const canRedo = useAnalyseStore((s) => s.future.length > 0);

  return (
    <div className="flex h-full min-h-0 flex-col rounded-lg border border-border bg-surface p-4">
      <Tabs defaultValue="palette" className="flex min-h-0 flex-1 flex-col">
        <TabsList variant="line" className="justify-start gap-10 self-start">
          <TabsTrigger value="palette" className="flex-none px-0">
            Palette
          </TabsTrigger>
          <TabsTrigger value="lightness" className="flex-none px-0">
            Lightness
          </TabsTrigger>
          <TabsTrigger value="3d" className="flex-none px-0">
            3D color space
          </TabsTrigger>
        </TabsList>

        <TabsContent value="palette" className="mt-4 flex min-h-0 flex-col overflow-y-auto">
          <div className="mb-3 flex flex-shrink-0 items-center justify-between gap-4">
            <p className="text-2xs text-ink-faint">
              {"Already have design tokens? Add them here and we'll analyse their lightness and how they sit in 3D colour space."}
            </p>
            <div className="flex flex-shrink-0 items-center gap-2">
              <Button variant="outline" size="sm" onClick={redo} disabled={!canRedo}>
                Redo
              </Button>
              <Button variant="outline" size="sm" onClick={undo} disabled={!canUndo}>
                Undo
              </Button>
              <ConfirmDeleteDialog
                trigger={
                  <Button variant="outline" size="sm" disabled={sets.length === 0}>
                    Clear all
                  </Button>
                }
                title="Clear all color scales?"
                description="This removes every color scale and token you've entered. You can undo it from the toolbar if needed."
                actionLabel="Clear all"
                onConfirm={clearAll}
              />
              {/* Testing-only helper: fills the table with the real Decorative Colours palette (16 families x 11 shades) without hand-entering it. */}
              <Button variant="outline" size="sm" onClick={seedTestData}>
                Seed test data
              </Button>
            </div>
          </div>
          <AnalysePaletteTable />
        </TabsContent>

        <TabsContent value="lightness" className="mt-4 flex min-h-0 flex-1 flex-col overflow-y-auto">
          <AnalyseLightnessChart />
        </TabsContent>

        <TabsContent value="3d" className="mt-4 flex min-h-0 flex-col overflow-y-auto">
          <AnalyseColorSpacePlot />
        </TabsContent>
      </Tabs>
    </div>
  );
}

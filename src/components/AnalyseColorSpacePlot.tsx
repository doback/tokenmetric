import { useMemo, useState } from 'react';
import type { Data, Layout } from 'plotly.js-dist-min';
import Plot from '@/lib/plotly';
import type { AnalysisSpace } from '@/types/color';
import { computeInSpace } from '@/lib/color/analysisSpace';
import { sampleSrgbGamutSurface } from '@/lib/color/gamut';
import { useAnalyseStore } from '@/store/useAnalyseStore';
import { LabeledSwitch } from '@/components/LabeledSwitch';
import { SPACE_LABELS } from '@/components/AnalysisSpaceSelector';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Same rendering as Create's own 3D plot (Cam02UcsPlot.tsx) - same Plotly
// config, font, axis styling, gamut mesh overlay, camera-tracking behavior -
// duplicated here rather than imported since that component's data shape is
// "one BrandColor -> a synthesized tint/shade ramp" (lib/color/ramp.ts),
// while a set here already IS a list of real swatches with their own
// hexes; there's no ramp to generate; each set's own swatches are the trace.
const PLOT_FONT = { family: 'IBM Plex Mono, monospace', size: 11, color: '#9aa1ac' };

function minMax(values: number[]): [number, number] {
  return [Math.min(...values), Math.max(...values)];
}

/**
 * Analyse mode's 3D color space tab: every set's own swatches plotted as a
 * connected scatter3d trace (light-to-entry-order, same as they appear in
 * the Palette table) in the chosen analysis space, colored as the actual
 * swatch hex - the Analyse equivalent of Create's Cam02UcsPlot, reading
 * from useAnalyseStore instead of a single project's core colors.
 */
export function AnalyseColorSpacePlot() {
  const sets = useAnalyseStore((s) => s.sets);
  const [analysisSpace, setAnalysisSpace] = useState<AnalysisSpace>('cam02ucs');
  const [showGamut, setShowGamut] = useState(false);
  // Connects "token 1 of every color scale" to "token 1 of the next", etc,
  // the 3D equivalent of the Lightness tab's dashed position lines - lets a
  // discrepancy at a given position (e.g. one scale's 500 sitting far from
  // where every other scale's 500 lands) jump out even in 3D space.
  const [showPositionLinks, setShowPositionLinks] = useState(false);
  // Plotly's `uirevision` doesn't reliably carry a gl3d scene's camera
  // across a `Plotly.react` call on its own (unlike 2D zoom/pan) - each
  // re-render otherwise snaps the camera back to its default. Tracking the
  // user's last camera via `plotly_relayout` and feeding it back in as an
  // explicit `scene.camera` makes it survive re-renders (toggling the
  // gamut mesh, adding a swatch, etc.).
  const [camera, setCamera] = useState<Record<string, unknown> | undefined>(undefined);

  // Computed unconditionally (not just when the toggle is on) so its x/y
  // extent can fix the plot's axis ranges below - otherwise Plotly
  // autoranges to whatever's currently plotted, and toggling the mesh on
  // (much wider than a typical palette) snaps the axes to a new scale,
  // making the color trajectories visibly jump.
  const gamutMesh = useMemo(() => sampleSrgbGamutSurface(analysisSpace), [analysisSpace]);

  const setsWithColor = useMemo(
    () =>
      sets
        .map((s) => ({ ...s, swatches: s.swatches.filter((sw) => sw.hex !== '') }))
        .filter((s) => s.swatches.length > 0),
    [sets]
  );

  const { data, layout } = useMemo(() => {
    // Computed once per set and reused for both its own trace and the
    // cross-scale position-link grouping below, rather than calling
    // computeInSpace twice for the same token.
    const perSet = setsWithColor.map((s) => ({
      name: s.name || 'Untitled',
      swatches: s.swatches,
      points: s.swatches.map((sw) => computeInSpace(sw.hex, analysisSpace).coords3d),
    }));

    const setTraces: Partial<Data>[] = perSet.map(({ name, swatches, points }) => ({
      type: 'scatter3d',
      mode: 'markers+lines',
      name,
      x: points.map((p) => p.x),
      y: points.map((p) => p.y),
      z: points.map((p) => p.z),
      text: swatches.map((sw) => `${name} · ${sw.name || sw.hex}`),
      hovertemplate: '%{text}<extra></extra>',
      marker: { size: 5, color: swatches.map((sw) => sw.hex) },
      line: { color: '#5c6370', width: 2 },
      showlegend: false,
    }));

    const positionTraces: Partial<Data>[] = showPositionLinks
      ? (() => {
          const byIndex = new Map<number, { x: number; y: number; z: number }[]>();
          perSet.forEach(({ points }) => {
            points.forEach((p, index) => {
              const pts = byIndex.get(index) ?? [];
              pts.push(p);
              byIndex.set(index, pts);
            });
          });
          return [...byIndex.entries()]
            .filter(([, pts]) => pts.length >= 2)
            .map(([index, pts]) => ({
              type: 'scatter3d',
              mode: 'lines',
              x: pts.map((p) => p.x),
              y: pts.map((p) => p.y),
              z: pts.map((p) => p.z),
              line: { color: '#9aa1ac', width: 2, dash: 'dot' },
              opacity: 0.55,
              hoverinfo: 'skip',
              showlegend: false,
              name: `Token ${index + 1}`,
            }));
        })()
      : [];

    const gamutTrace: Partial<Data>[] = showGamut
      ? [
          {
            type: 'mesh3d',
            x: gamutMesh.x,
            y: gamutMesh.y,
            z: gamutMesh.z,
            vertexcolor: gamutMesh.vertexColors,
            alphahull: 0,
            opacity: 0.16,
            flatshading: false,
            lighting: { ambient: 1, diffuse: 0, specular: 0 },
            hoverinfo: 'skip',
            showlegend: false,
            name: 'sRGB gamut',
          },
        ]
      : [];

    // Gamut mesh first, then position links, so the per-scale color
    // trajectories draw (and hover-hit-test) on top of both.
    const traces = [...gamutTrace, ...positionTraces, ...setTraces];

    const axisLabels = setsWithColor[0]
      ? computeInSpace(setsWithColor[0].swatches[0].hex, analysisSpace).axisLabels
      : { x: 'x', y: 'y', z: 'Lightness' };

    const axisStyle = {
      gridcolor: '#262a31',
      zerolinecolor: '#383e47',
      backgroundcolor: 'transparent',
      showbackground: false,
      tickfont: PLOT_FONT,
    };

    const layout: Partial<Layout> = {
      paper_bgcolor: 'transparent',
      font: PLOT_FONT,
      margin: { l: 0, r: 0, t: 8, b: 0 },
      // Constant across re-renders (toggling the gamut mesh, adding a
      // swatch, etc.) so Plotly keeps the user's current camera
      // orientation/zoom instead of resetting it to the layout default.
      uirevision: 'analyse-cam02-ucs-plot',
      scene: {
        // x/y fixed to the sRGB gamut's own peak extent (rather than
        // autoranging to whatever's plotted) so the scene is identical
        // whether or not the gamut mesh trace is actually shown.
        xaxis: { ...axisStyle, title: { text: axisLabels.x, font: PLOT_FONT }, range: minMax(gamutMesh.x) },
        yaxis: { ...axisStyle, title: { text: axisLabels.y, font: PLOT_FONT }, range: minMax(gamutMesh.y) },
        zaxis: { ...axisStyle, title: { text: axisLabels.z, font: PLOT_FONT }, range: [0, 100] },
        aspectmode: 'cube',
        domain: { x: [0, 1], y: [0.28, 1] },
        camera,
      },
    };

    return { data: traces, layout };
  }, [setsWithColor, analysisSpace, gamutMesh, showGamut, showPositionLinks, camera]);

  if (setsWithColor.length === 0) {
    return (
      <div className="flex h-[480px] items-center justify-center rounded border border-dashed border-border text-sm text-ink-faint">
        Add a color scale with some tokens to see the 3D plot.
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="mb-2 flex flex-shrink-0 items-center justify-end">
        <Select value={analysisSpace} onValueChange={(v) => setAnalysisSpace(v as AnalysisSpace)}>
          <SelectTrigger id="analyse-analysis-space" aria-label="Analysis color space" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SPACE_LABELS) as AnalysisSpace[]).map((space) => (
              <SelectItem key={space} value={space}>
                {SPACE_LABELS[space]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-4">
        <LabeledSwitch id="analyse-show-gamut" checked={showGamut} onCheckedChange={setShowGamut} label="Show sRGB gamut" />
        <LabeledSwitch
          id="analyse-show-position-links"
          checked={showPositionLinks}
          onCheckedChange={setShowPositionLinks}
          label="Connect matching tokens"
        />
      </div>
      <div className="min-h-[480px] flex-1">
        <Plot
          data={data}
          layout={layout}
          config={{ displayModeBar: true, modeBarButtonsToRemove: ['toImage'], responsive: true }}
          style={{ width: '100%', height: '100%' }}
          onRelayout={(figure: Record<string, unknown>) => {
            const nextCamera = figure['scene.camera'];
            if (nextCamera) setCamera(nextCamera as Record<string, unknown>);
          }}
        />
      </div>
    </div>
  );
}

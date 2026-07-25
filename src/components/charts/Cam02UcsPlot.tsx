import { useMemo, useState } from 'react';
import type { Data, Layout } from 'plotly.js-dist-min';
import Plot from '@/lib/plotly';
import type { AnalysisSpace, BrandColor } from '@/types/color';
import { computeInSpace } from '@/lib/color/analysisSpace';
import { generateRampAtSteps } from '@/lib/color/ramp';
import { sampleSrgbGamutSurface } from '@/lib/color/gamut';
import { LabeledSwitch } from '@/components/LabeledSwitch';

interface Props {
  colors: BrandColor[];
  analysisSpace: AnalysisSpace;
  /** Same lightness steps as the Palette table (lib/color/lightnessPlanner.ts) - core colors + Lightness Planner candidates. */
  steps: number[];
}

const PLOT_FONT = { family: 'IBM Plex Mono, monospace', size: 11, color: '#9aa1ac' };

/**
 * 3D scatter of every color's generated tint/shade ramp (see
 * lib/color/ramp.ts, same steps as the Palette table below it) in the
 * active analysis space - one connected trace per brand color, running
 * from its lightest to darkest step, rather than a single point per color.
 * Points are colored as the actual ramp swatch. Optionally overlays the
 * full sRGB gamut boundary (lib/color/gamut.ts) as a faint translucent
 * mesh, so your palette's coordinates can be compared against how much of
 * the displayable space they actually use.
 */
export function Cam02UcsPlot({ colors, analysisSpace, steps }: Props) {
  const [showGamut, setShowGamut] = useState(false);

  const gamutMesh = useMemo(
    () => (showGamut ? sampleSrgbGamutSurface(analysisSpace) : null),
    [showGamut, analysisSpace]
  );

  const { data, layout } = useMemo(() => {
    const colorTraces: Partial<Data>[] = colors.map((color) => {
      const ramp = generateRampAtSteps(color.hex, steps);
      const points = ramp.map((hex) => computeInSpace(hex, analysisSpace));
      return {
        type: 'scatter3d',
        mode: 'markers+lines',
        name: color.name,
        x: points.map((p) => p.coords3d.x),
        y: points.map((p) => p.coords3d.y),
        z: points.map((p) => p.coords3d.z),
        text: steps.map((s) => `${color.name} · L ${s}`),
        hovertemplate: '%{text}<extra></extra>',
        marker: { size: 5, color: ramp },
        line: { color: '#5c6370', width: 2 },
        showlegend: false,
      };
    });

    const gamutTrace: Partial<Data>[] = gamutMesh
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

    // Gamut mesh first so the color trajectories draw (and hover-hit-test) on top of it.
    const traces = [...gamutTrace, ...colorTraces];

    const axisLabels = colors[0]
      ? computeInSpace(colors[0].hex, analysisSpace).axisLabels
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
      scene: {
        xaxis: { ...axisStyle, title: { text: axisLabels.x, font: PLOT_FONT } },
        yaxis: { ...axisStyle, title: { text: axisLabels.y, font: PLOT_FONT } },
        zaxis: { ...axisStyle, title: { text: axisLabels.z, font: PLOT_FONT }, range: [0, 100] },
        aspectmode: 'cube',
        domain: { x: [0, 1], y: [0.28, 1] },
      },
    };

    return { data: traces, layout };
  }, [colors, analysisSpace, steps, gamutMesh]);

  if (colors.length === 0) {
    return <EmptyState message="Add at least one color to see the 3D plot." />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <LabeledSwitch id="show-gamut" checked={showGamut} onCheckedChange={setShowGamut} label="Show sRGB gamut" />
      <div className="min-h-[480px] flex-1">
        <Plot
          data={data}
          layout={layout}
          config={{ displayModeBar: true, modeBarButtonsToRemove: ['toImage'], responsive: true }}
          style={{ width: '100%', height: '100%' }}
        />
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex h-[480px] items-center justify-center rounded border border-dashed border-border text-sm text-ink-faint">
      {message}
    </div>
  );
}

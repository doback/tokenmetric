import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { GripVertical, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { useAnalyseStore } from '@/store/useAnalyseStore';
import { labLightness } from '@/lib/color/lightnessPlanner';
import { Switch } from '@/components/ui/switch';

// Same SVG grammar as Create's own Lightness chart (LightnessPlanner.tsx's
// StepChart) - margins, dimensions, scales - kept as a local copy rather
// than importing from there since that file's helpers are single-series
// (one project's colors) and module-private; this chart is multi-series
// (one lane per set) and duplicating a few constants is simpler and safer
// than reshaping Create's working chart to serve two call sites.
const MARGIN = { left: 40, right: 12, top: 8, bottom: 22 };
const SVG_W = 720;
const SVG_H = 420;
const PLOT_W = SVG_W - MARGIN.left - MARGIN.right;
const PLOT_H = SVG_H - MARGIN.top - MARGIN.bottom;
const TICKS = [0, 20, 40, 60, 80, 100];
/** Fallback line/legend color for a set with no valid-hex swatches yet. */
const NEUTRAL_CORE = '#8a8a93';

const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
const WHEEL_ZOOM_FACTOR = 1.005;
const BUTTON_ZOOM_FACTOR = 1.03;

function xScaleFor(n: number) {
  const denom = Math.max(n - 1, 1);
  return (pos: number) => MARGIN.left + ((pos - 1) / denom) * PLOT_W;
}

// Fixed 0-100 domain, not derived from the data - the axis always shows the
// full lightness range so a set's position on it stays meaningful and
// comparable even as other sets are toggled on/off.
function yScaleFor(domainMax: number) {
  return (v: number) => MARGIN.top + PLOT_H - (v / domainMax) * PLOT_H;
}

/** Signed whole-number delta, e.g. 6 -> "+6", -7 -> "-7", null (no neighbor on that side) -> "—". */
function formatSeparation(delta: number | null): string {
  if (delta === null) return '—';
  return `${delta > 0 ? '+' : ''}${delta.toFixed(0)}`;
}

/** Keeps the (0..1, 0..1)-normalized viewBox window inside the full SVG_W x SVG_H canvas. */
function clampPan(pan: { x: number; y: number }, zoom: number) {
  const viewW = SVG_W / zoom;
  const viewH = SVG_H / zoom;
  return {
    x: Math.min(Math.max(pan.x, 0), Math.max(0, SVG_W - viewW)),
    y: Math.min(Math.max(pan.y, 0), Math.max(0, SVG_H - viewH)),
  };
}

interface LaneEntry {
  swatchId: string;
  swatchName: string;
  hex: string;
  lightness: number;
  /** Position among this set's own valid-hex swatches (0 = first) - used to connect "swatch 1 of every set" etc. across lanes. */
  index: number;
}

interface Lane {
  setId: string;
  setName: string;
  coreColor: string;
  entries: LaneEntry[];
}

/**
 * Analyse mode's Lightness tab: one lane per visible set, laid out side by
 * side along a shared 0-100 lightness axis (always shown in full, styled
 * like Create's own Lightness chart - gridlines, ticks, ringed dots) so
 * sets are easy to compare at a glance. Each set's swatches are plotted at
 * their actual L* value within its own lane (not an evenly-spaced rank
 * slot), so a set's line always reflects real distance on the scale - a
 * set spanning L 20-80 visibly stretches further than one spanning 40-60.
 * A set's lane/line is colored by its "core" color - its first swatch with
 * a hex entered, a best-effort stand-in since sets have no explicit "this
 * one is the core" flag. Scroll/pinch or the +/- controls zoom in on a
 * cluster of close swatches; drag to pan once zoomed in.
 */
export function AnalyseLightnessChart() {
  const sets = useAnalyseStore((s) => s.sets);
  const moveSet = useAnalyseStore((s) => s.moveSet);
  const [hiddenSetIds, setHiddenSetIds] = useState<Set<string>>(new Set());
  const [draggedSetId, setDraggedSetId] = useState<string | null>(null);
  const [dragOverSetId, setDragOverSetId] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number; containerWidth: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; pan: { x: number; y: number }; zoom: number } | null>(null);

  function toggleSet(setId: string) {
    setHiddenSetIds((prev) => {
      const next = new Set(prev);
      if (next.has(setId)) next.delete(setId);
      else next.add(setId);
      return next;
    });
  }

  // `px`/`py` are the zoom focus point as a 0..1 fraction of the rendered
  // element (e.g. the cursor position, or 0.5/0.5 for the toolbar buttons) -
  // keeps whatever's under that point stationary as the zoom level changes.
  function applyZoom(factor: number, px: number, py: number) {
    setZoom((prevZoom) => {
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prevZoom * factor));
      setPan((prevPan) => {
        const prevViewW = SVG_W / prevZoom;
        const prevViewH = SVG_H / prevZoom;
        const svgX = prevPan.x + px * prevViewW;
        const svgY = prevPan.y + py * prevViewH;
        const nextViewW = SVG_W / nextZoom;
        const nextViewH = SVG_H / nextZoom;
        return clampPan({ x: svgX - px * nextViewW, y: svgY - py * nextViewH }, nextZoom);
      });
      return nextZoom;
    });
  }

  function resetZoom() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  // Wheel zoom needs a non-passive native listener - React's synthetic
  // onWheel is passive by default, so calling preventDefault() inside it
  // logs a warning and doesn't actually stop the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function handleWheel(e: WheelEvent) {
      e.preventDefault();
      const rect = svg!.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      applyZoom(e.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR, px, py);
    }
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleDragStart(e: ReactMouseEvent) {
    if (zoom <= MIN_ZOOM) return;
    setIsDragging(true);
    dragStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, pan, zoom };
  }

  useEffect(() => {
    if (!isDragging) return;
    function handleMove(e: globalThis.MouseEvent) {
      const start = dragStartRef.current;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!start || !rect) return;
      const dx = ((e.clientX - start.mouseX) / rect.width) * (SVG_W / start.zoom);
      const dy = ((e.clientY - start.mouseY) / rect.height) * (SVG_H / start.zoom);
      setPan(clampPan({ x: start.pan.x - dx, y: start.pan.y - dy }, start.zoom));
    }
    function handleUp() {
      setIsDragging(false);
      dragStartRef.current = null;
    }
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDragging]);

  const coreColorBySet = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sets) {
      const core = s.swatches.find((sw) => sw.hex !== '');
      map.set(s.id, core ? core.hex : NEUTRAL_CORE);
    }
    return map;
  }, [sets]);

  const lanes = useMemo<Lane[]>(
    () =>
      sets
        .filter((s) => !hiddenSetIds.has(s.id))
        .map((s) => ({
          setId: s.id,
          setName: s.name || 'Untitled',
          coreColor: coreColorBySet.get(s.id) ?? NEUTRAL_CORE,
          // Kept in the set's own entry order (not sorted by lightness) - this
          // order is what "swatch 1", "swatch 2" etc. means for the
          // cross-lane position lines below.
          entries: s.swatches
            .filter((sw) => sw.hex !== '')
            .map((sw, index) => ({
              swatchId: sw.id,
              swatchName: sw.name,
              hex: sw.hex,
              lightness: labLightness(sw.hex),
              index,
            })),
        })),
    [sets, hiddenSetIds, coreColorBySet]
  );

  const totalSwatches = lanes.reduce((sum, lane) => sum + lane.entries.length, 0);
  const n = Math.max(lanes.length, 1);
  const xScale = xScaleFor(n);
  const yScale = yScaleFor(100);

  // "Swatch 1 of every set" connected to "swatch 1 of the next set", etc,
  // left to right across lanes - lets a discrepancy at a given position
  // (e.g. one set's 3rd swatch sitting much lighter than the rest) jump out
  // even though each set's own vertical line already reads fine on its own.
  const positionLines = (() => {
    const byIndex = new Map<number, { x: number; y: number }[]>();
    lanes.forEach((lane, laneIdx) => {
      const laneX = xScale(laneIdx + 1);
      lane.entries.forEach((e) => {
        const points = byIndex.get(e.index) ?? [];
        points.push({ x: laneX, y: yScale(e.lightness) });
        byIndex.set(e.index, points);
      });
    });
    return [...byIndex.entries()].filter(([, points]) => points.length >= 2);
  })();

  // "Separation" = this token's lightness minus its immediate neighbors' -
  // same convention as Create's own Lightness Planner tooltip. Neighbors are
  // the previous/next entry in the lane's own order (the same order its
  // connecting line is drawn in), not sorted by lightness.
  const hoveredEntry = useMemo(() => {
    if (!hoveredKey) return null;
    for (const lane of lanes) {
      const idx = lane.entries.findIndex((e) => `${lane.setId}:${e.swatchId}` === hoveredKey);
      if (idx === -1) continue;
      const entry = lane.entries[idx];
      const prev = idx > 0 ? lane.entries[idx - 1] : null;
      const next = idx < lane.entries.length - 1 ? lane.entries[idx + 1] : null;
      return {
        ...entry,
        setName: lane.setName,
        toPrev: prev ? entry.lightness - prev.lightness : null,
        toNext: next ? entry.lightness - next.lightness : null,
      };
    }
    return null;
  }, [lanes, hoveredKey]);

  function positionInContainer(e: ReactMouseEvent) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, containerWidth: rect.width };
  }

  if (sets.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded border border-dashed border-border text-sm text-ink-faint">
        Add a color scale with some tokens to see their lightness distribution.
      </div>
    );
  }

  // A CSS transform (not the viewBox attribute) drives zoom/pan - viewBox
  // changes apply instantly with no way to animate between them, while a
  // transform is a real CSS property the browser can smoothly interpolate,
  // which is what makes the zoom actually feel smooth instead of jumping
  // between steps. No transition while actively dragging, so panning tracks
  // the cursor immediately instead of lagging behind it.
  const contentTransform = {
    transform: `scale(${zoom}) translate(${-pan.x}px, ${-pan.y}px)`,
    transformOrigin: '0px 0px',
    transition: isDragging ? 'none' : 'transform 180ms ease-out',
  };

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <aside className="flex w-44 flex-shrink-0 flex-col gap-2 overflow-y-auto">
        <p className="text-2xs font-medium uppercase tracking-wide text-ink-faint">Color scales</p>
        {sets.map((s) => {
          const count = s.swatches.filter((sw) => sw.hex !== '').length;
          const reorderable = sets.length > 1;
          return (
            <div
              key={s.id}
              className={`group flex items-center gap-1 rounded transition-opacity ${
                draggedSetId === s.id ? 'opacity-40' : ''
              } ${dragOverSetId === s.id && draggedSetId !== s.id ? 'ring-2 ring-inset ring-accent' : ''}`}
              onDragOver={(e) => {
                if (!reorderable || !draggedSetId) return;
                e.preventDefault();
                setDragOverSetId(s.id);
              }}
              onDragLeave={() => setDragOverSetId((id) => (id === s.id ? null : id))}
              onDrop={(e) => {
                if (!reorderable) return;
                e.preventDefault();
                if (draggedSetId && draggedSetId !== s.id) moveSet(draggedSetId, s.id);
                setDraggedSetId(null);
                setDragOverSetId(null);
              }}
            >
              {reorderable && (
                <div
                  draggable
                  onDragStart={(e) => {
                    setDraggedSetId(s.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => {
                    setDraggedSetId(null);
                    setDragOverSetId(null);
                  }}
                  aria-label={`Reorder ${s.name || 'color scale'}`}
                  // mr-3 (not just the row's own gap-1) so this doesn't sit inside the
                  // Switch's own after:-inset-x-3 expanded hit target right next to it.
                  className="mr-3 flex flex-shrink-0 cursor-grab items-center text-ink-faint opacity-0 transition active:cursor-grabbing group-hover:opacity-70"
                >
                  <GripVertical className="size-3.5" />
                </div>
              )}
              <Switch
                id={`set-visible-${s.id}`}
                size="sm"
                checked={!hiddenSetIds.has(s.id)}
                onCheckedChange={() => toggleSet(s.id)}
              />
              <label htmlFor={`set-visible-${s.id}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 flex-shrink-0 rounded-full border border-border-strong"
                  style={{ backgroundColor: coreColorBySet.get(s.id) }}
                  aria-hidden
                />
                <span className="truncate text-2xs text-ink">{s.name || 'Untitled'}</span>
              </label>
              <span className="flex-shrink-0 text-2xs tabular text-ink-faint">{count}</span>
            </div>
          );
        })}
      </aside>

      <div
        ref={containerRef}
        onMouseMove={(e) => {
          const pos = positionInContainer(e);
          if (pos) setMousePos(pos);
        }}
        className="relative min-w-0 flex-1 rounded-md border border-border bg-surface-raised px-3 pb-1 pt-3"
      >
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h3 className="text-2xs font-medium text-ink">Lightness</h3>
          <div className="flex items-center gap-3">
            <span className="text-2xs tabular text-ink-faint">{totalSwatches} tokens</span>
            <div className="flex items-center gap-1">
              <span className="w-9 text-right text-2xs tabular text-ink-faint">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => applyZoom(1 / BUTTON_ZOOM_FACTOR, 0.5, 0.5)}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Zoom out"
                title="Zoom out"
                className="rounded p-1 text-ink-faint transition hover:text-ink disabled:pointer-events-none disabled:opacity-30"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyZoom(BUTTON_ZOOM_FACTOR, 0.5, 0.5)}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Zoom in"
                title="Zoom in"
                className="rounded p-1 text-ink-faint transition hover:text-ink disabled:pointer-events-none disabled:opacity-30"
              >
                <ZoomIn className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                aria-label="Reset zoom"
                title="Reset zoom"
                className="rounded p-1 text-ink-faint transition hover:text-ink disabled:pointer-events-none disabled:opacity-30"
              >
                <Maximize2 className="size-3.5" />
              </button>
            </div>
          </div>
        </div>

        {totalSwatches === 0 ? (
          <div className="flex h-32 items-center justify-center text-sm text-ink-faint">
            No visible tokens to plot - tick a color scale on the left, or add hex values to one.
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className={`block w-full select-none ${zoom > MIN_ZOOM ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
            role="img"
            aria-label="Lightness"
            onMouseDown={handleDragStart}
            onDoubleClick={resetZoom}
          >
            <g style={contentTransform}>
            {lanes.map((lane, i) => (
              <line
                key={`gx-${lane.setId}`}
                x1={xScale(i + 1)}
                x2={xScale(i + 1)}
                y1={MARGIN.top}
                y2={MARGIN.top + PLOT_H}
                className="stroke-border"
                strokeWidth={1}
              />
            ))}
            {TICKS.map((v) => (
              <g key={`gy-${v}`}>
                <line
                  x1={MARGIN.left}
                  x2={MARGIN.left + PLOT_W}
                  y1={yScale(v)}
                  y2={yScale(v)}
                  className="stroke-border"
                  strokeWidth={1}
                />
                <text x={MARGIN.left - 6} y={yScale(v) + 3} textAnchor="end" className="fill-ink-faint text-[9px] tabular">
                  {v}
                </text>
              </g>
            ))}
            <line
              x1={MARGIN.left}
              x2={MARGIN.left + PLOT_W}
              y1={MARGIN.top + PLOT_H}
              y2={MARGIN.top + PLOT_H}
              className="stroke-border-strong"
              strokeWidth={1.5}
            />

            {positionLines.map(([index, points]) => {
              const d = points.map((p, j) => `${j === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
              return (
                <path
                  key={`pos-${index}`}
                  d={d}
                  fill="none"
                  className="stroke-ink-faint"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.6}
                />
              );
            })}

            {lanes.map((lane, i) => {
              if (lane.entries.length < 2) return null;
              const laneX = xScale(i + 1);
              const d = lane.entries.map((e, j) => `${j === 0 ? 'M' : 'L'} ${laneX} ${yScale(e.lightness)}`).join(' ');
              return <path key={lane.setId} d={d} fill="none" stroke={lane.coreColor} strokeWidth={2} opacity={0.85} />;
            })}

            {lanes.map((lane, i) => {
              const laneX = xScale(i + 1);
              return lane.entries.map((e) => {
                const key = `${lane.setId}:${e.swatchId}`;
                const cy = yScale(e.lightness);
                const isHovered = hoveredKey === key;
                return (
                  <g key={key}>
                    <circle
                      cx={laneX}
                      cy={cy}
                      r={10}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoveredKey(key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    />
                    <circle
                      cx={laneX}
                      cy={cy}
                      r={7.5}
                      fill="none"
                      stroke="var(--color-ink)"
                      strokeWidth={1.25}
                      opacity={isHovered ? 0.8 : 0.45}
                      pointerEvents="none"
                    />
                    <circle
                      cx={laneX}
                      cy={cy}
                      r={4.5}
                      fill={e.hex}
                      stroke="var(--color-surface)"
                      strokeWidth={2}
                      opacity={isHovered ? 1 : 0.9}
                      pointerEvents="none"
                    />
                  </g>
                );
              });
            })}
            </g>
          </svg>
        )}

        {hoveredEntry && mousePos && !isDragging && (
          <div
            className="pointer-events-none absolute z-10"
            style={
              mousePos.x > mousePos.containerWidth / 2
                ? { right: mousePos.containerWidth - mousePos.x + 14, top: mousePos.y - 8 }
                : { left: mousePos.x + 14, top: mousePos.y - 8 }
            }
          >
            <div className="min-w-[160px] rounded-md border border-border bg-surface-raised px-2.5 py-2 text-2xs shadow-lg">
              <div className="font-semibold text-ink">{hoveredEntry.swatchName || 'Unnamed token'}</div>
              <div className="text-ink-faint">{hoveredEntry.setName}</div>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <span className="text-ink-muted">Lightness</span>
                <span className="tabular font-medium text-ink">{hoveredEntry.lightness.toFixed(0)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-muted">Hex</span>
                <span className="tabular font-medium text-ink">{hoveredEntry.hex}</span>
              </div>
              {(hoveredEntry.toPrev !== null || hoveredEntry.toNext !== null) && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-ink-muted">Separation</span>
                  <span className="tabular font-medium text-ink">
                    {formatSeparation(hoveredEntry.toPrev)}/{formatSeparation(hoveredEntry.toNext)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

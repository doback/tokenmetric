import { useMemo, useRef, useState } from 'react';
import type { BrandColor, PlannerCandidate } from '@/types/color';
import { useProjectStore } from '@/store/useProjectStore';
import { LabeledSwitch } from '@/components/LabeledSwitch';
import { contrastRatio } from '@/lib/color/contrast';
import {
  contrastForLightness,
  findLargestGap,
  grayHexAtLightness,
  labLightness,
  optimizeByContrast,
  optimizeByLightness,
  type PlannerEntry,
} from '@/lib/color/lightnessPlanner';

interface Props {
  colors: BrandColor[];
  background: string;
  /** Lifted to the parent so the Palette table (LightnessContrastSteps) can derive its steps from the same candidates. */
  candidates: PlannerCandidate[];
  onCandidatesChange: (next: PlannerCandidate[]) => void;
  /** Undo/redo history is ephemeral (not persisted) and lives in the parent alongside `candidates`. */
  canUndo: boolean;
  onUndo: () => void;
  canRedo: boolean;
  onRedo: () => void;
}

const WCAG_THRESHOLDS = [
  { value: 3, label: 'AA large · 3:1' },
  { value: 4.5, label: 'AA · 4.5:1' },
  { value: 7, label: 'AAA · 7:1' },
];

const MARGIN = { left: 40, right: 12, top: 8, bottom: 22 };
const SVG_W = 720;
const SVG_H = 170;
const PLOT_W = SVG_W - MARGIN.left - MARGIN.right;
const PLOT_H = SVG_H - MARGIN.top - MARGIN.bottom;

function xScaleFor(n: number) {
  const denom = Math.max(n - 1, 1);
  return (pos: number) => MARGIN.left + ((pos - 1) / denom) * PLOT_W;
}

function yScaleFor(domainMax: number) {
  return (v: number) => MARGIN.top + PLOT_H - (v / domainMax) * PLOT_H;
}

function stepPath(values: number[], xScale: (p: number) => number, yScale: (v: number) => number, n: number) {
  let d = '';
  values.forEach((v, i) => {
    const pos = i + 1;
    const xStart = xScale(Math.max(1, pos - 0.5));
    const xEnd = xScale(Math.min(n, pos + 0.5));
    const y = yScale(v);
    d += i === 0 ? `M ${xStart} ${y} ` : `L ${xStart} ${y} `;
    d += `L ${xEnd} ${y} `;
  });
  return d;
}

interface StepChartProps {
  entries: PlannerEntry[];
  valueOf: (e: PlannerEntry) => number;
  domainMax: number;
  tickStep: number;
  unitLabel: string;
  lineColor: string;
  hoveredId: string | null;
  hoveredIndex: number;
  onHover: (id: string | null) => void;
  onCandidateClick: (id: string, event: React.MouseEvent) => void;
  showThresholds?: boolean;
}

function StepChart({
  entries,
  valueOf,
  domainMax,
  tickStep,
  unitLabel,
  lineColor,
  hoveredId,
  hoveredIndex,
  onHover,
  onCandidateClick,
  showThresholds,
}: StepChartProps) {
  const n = Math.max(entries.length, 1);
  const xScale = xScaleFor(n);
  const yScale = yScaleFor(domainMax);
  const values = entries.map(valueOf);

  const ticks: number[] = [];
  for (let v = 0; v <= domainMax; v += tickStep) ticks.push(v);

  return (
    <svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} className="block w-full" role="img" aria-label={unitLabel}>
      {/* gridlines */}
      {entries.map((_, i) => (
        <line
          key={`gx-${i}`}
          x1={xScale(i + 1)}
          x2={xScale(i + 1)}
          y1={MARGIN.top}
          y2={MARGIN.top + PLOT_H}
          className="stroke-border"
          strokeWidth={1}
        />
      ))}
      {ticks.map((v) => (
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

      {showThresholds &&
        WCAG_THRESHOLDS.map((th) => (
          <g key={th.label}>
            <line
              x1={MARGIN.left}
              x2={MARGIN.left + PLOT_W}
              y1={yScale(th.value)}
              y2={yScale(th.value)}
              className="stroke-ink-faint"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <text x={MARGIN.left + PLOT_W} y={yScale(th.value) - 4} textAnchor="end" className="fill-ink-faint text-[8.5px]">
              {th.label}
            </text>
          </g>
        ))}

      {values.length > 0 && (
        <path d={stepPath(values, xScale, yScale, n)} fill="none" stroke={lineColor} strokeWidth={2} />
      )}

      {entries.map((e, i) => {
        const cx = xScale(i + 1);
        const cy = yScale(values[i]);
        const isHovered = hoveredId === e.id;
        return (
          <g key={e.id}>
            <rect
              x={xScale(Math.max(1, i + 1 - 0.5))}
              y={MARGIN.top}
              width={Math.max(1, xScale(Math.min(n, i + 1 + 0.5)) - xScale(Math.max(1, i + 1 - 0.5)))}
              height={PLOT_H}
              fill="transparent"
              className={e.isCandidate ? 'cursor-pointer' : 'cursor-crosshair'}
              onMouseEnter={() => onHover(e.id)}
              onMouseLeave={() => onHover(null)}
              onClick={(evt) => e.isCandidate && onCandidateClick(e.id, evt)}
            />
            {!e.isCandidate && (
              <circle
                cx={cx}
                cy={cy}
                r={7.5}
                fill="none"
                stroke="var(--color-ink)"
                strokeWidth={1.25}
                opacity={isHovered ? 0.8 : 0.45}
                pointerEvents="none"
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={e.isCandidate ? 5 : 4.5}
              fill={e.hex}
              stroke="var(--color-surface)"
              strokeWidth={2}
              strokeDasharray={e.isCandidate ? '2 1.5' : undefined}
              opacity={isHovered ? 1 : 0.9}
              pointerEvents="none"
            />
          </g>
        );
      })}

      {hoveredIndex >= 0 && (
        <g pointerEvents="none">
          <line
            x1={xScale(hoveredIndex + 1)}
            x2={xScale(hoveredIndex + 1)}
            y1={MARGIN.top}
            y2={MARGIN.top + PLOT_H}
            className="stroke-ink-muted"
            strokeWidth={1}
          />
          <line
            x1={MARGIN.left}
            x2={MARGIN.left + PLOT_W}
            y1={yScale(values[hoveredIndex])}
            y2={yScale(values[hoveredIndex])}
            className="stroke-ink-muted"
            strokeWidth={1}
          />
        </g>
      )}
    </svg>
  );
}

/** Signed whole-number delta, e.g. 6 -> "+6", -7 -> "-7", null (no neighbor on that side) -> "—". */
function formatSeparation(delta: number | null): string {
  if (delta === null) return '—';
  return `${delta > 0 ? '+' : ''}${delta.toFixed(0)}`;
}

function Tooltip({
  entry,
  prev,
  next,
  background,
}: {
  entry: PlannerEntry;
  prev: PlannerEntry | null;
  next: PlannerEntry | null;
  background: string;
}) {
  const contrastRatioDelta = prev ? entry.contrast / prev.contrast : null;
  // Gap to each neighbor in the chart's current order (insertion or sorted-by-lightness) - same
  // "current minus neighbor" convention on both sides so the two numbers read as one continuous step.
  const toPrev = prev ? entry.lightness - prev.lightness : null;
  const toNext = next ? entry.lightness - next.lightness : null;
  return (
    <div className="min-w-[168px] rounded-md border border-border bg-surface-raised px-2.5 py-2 text-2xs shadow-lg">
      <div className="font-semibold text-ink">
        {entry.name}
        {entry.isCandidate && <span className="ml-1.5 text-warn">CANDIDATE · click to adjust</span>}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-3">
        <span className="text-ink-muted">Lightness</span>
        <span className="tabular font-medium text-ink">
          {entry.lightness.toFixed(0)}
          <span className="ml-1 text-ink-faint">({entry.lightness.toFixed(1)})</span>
        </span>
      </div>

      {(prev || next) && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-ink-muted">Separation</span>
          <span className="tabular font-medium text-ink">
            {formatSeparation(toPrev)}/{formatSeparation(toNext)}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-ink-muted">WCAG 2.0 contrast</span>
        <span className="tabular font-medium text-ink">
          {entry.contrast.toFixed(2)}:1
          {contrastRatioDelta !== null && (
            <span className="ml-1 text-ink-faint">(×{contrastRatioDelta.toFixed(1)})</span>
          )}
        </span>
      </div>

      <div className="mt-1.5 flex items-center gap-1.5 border-t border-border pt-1.5 text-ink-faint">
        <span
          className="h-2.5 w-2.5 flex-shrink-0 rounded-full border border-border-strong"
          style={{ backgroundColor: background }}
          aria-hidden
        />
        <span>vs background {background}</span>
      </div>
    </div>
  );
}

function CandidateEditor({
  draft,
  onDraftChange,
  onSave,
  onRemove,
  onCancel,
}: {
  draft: string;
  onDraftChange: (v: string) => void;
  onSave: () => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="min-w-[168px] rounded-md border border-accent bg-surface-raised px-2.5 py-2 text-2xs shadow-lg">
      <div className="mb-1.5 font-semibold text-ink">Adjust lightness</div>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          max={100}
          autoFocus
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSave();
            if (e.key === 'Escape') onCancel();
          }}
          className="w-16 rounded border border-border bg-surface px-1.5 py-1 text-2xs tabular text-ink focus:border-accent focus:outline-none"
        />
        <button
          onClick={onSave}
          className="rounded border border-accent-dim px-2 py-1 text-2xs font-medium text-accent transition hover:bg-accent-dim/30"
        >
          Save
        </button>
      </div>
      <button onClick={onRemove} className="mt-1.5 text-2xs text-ink-faint transition hover:text-warn">
        Remove candidate
      </button>
    </div>
  );
}

/**
 * Ported from a standalone reference tool ("Where should the lightness
 * level be for your color token?"): step charts of Lightness and Contrast
 * for the current palette, plus "candidate" what-if lightness probes you
 * can add to preview gaps before committing to a real brand color. Always
 * uses CIE Lab L* (see lib/color/lightnessPlanner.ts) rather than the
 * app-wide analysis space, since it's specifically a WCAG/token-planning
 * tool. Candidates are lifted to the parent (rather than owned here) so the
 * Palette table can derive its ramp steps from the same list; both they and
 * this list live in the persisted project store so they survive a refresh.
 */
export function LightnessPlanner({
  colors,
  background,
  candidates,
  onCandidatesChange,
  canUndo,
  onUndo,
  canRedo,
  onRedo,
}: Props) {
  const [draftLightness, setDraftLightness] = useState('');
  const [showWcag, setShowWcag] = useState(true);
  const [showTable, setShowTable] = useState(true);
  // Persisted (rather than local state) so it survives a refresh, same as
  // the candidates below.
  const sortedByLightness = useProjectStore((s) => s.project.sortedByLightness);
  const setSortedByLightness = useProjectStore((s) => s.setSortedByLightness);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number; containerWidth: number } | null>(null);
  const chartsContainerRef = useRef<HTMLDivElement>(null);

  // Editing a candidate's lightness from a click on its chart point. The
  // popover's position is frozen at the click (`editorAnchor`), not the
  // live `mousePos`, so it doesn't run away as the cursor moves toward it.
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editorAnchor, setEditorAnchor] = useState<{ x: number; y: number; containerWidth: number } | null>(null);

  function positionInContainer(e: React.MouseEvent) {
    const rect = chartsContainerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, containerWidth: rect.width };
  }

  function handleChartsMouseMove(e: React.MouseEvent) {
    const pos = positionInContainer(e);
    if (pos) setMousePos(pos);
  }

  function handleCandidateClick(id: string, event: React.MouseEvent) {
    const candidate = candidates.find((c) => c.id === id);
    if (!candidate) return;
    setEditingCandidateId(id);
    setEditDraft(String(Math.round(candidate.lightness)));
    // Computed straight from the click event, not the hover-tracked `mousePos`
    // - that only updates on mousemove, so it can still be null/stale for a
    // click that didn't arrive via a preceding pointer move (e.g. a synthetic
    // click, or the very first interaction in the panel).
    setEditorAnchor(positionInContainer(event));
    setHoveredId(id);
  }

  function saveCandidateEdit() {
    if (!editingCandidateId) return;
    const v = parseFloat(editDraft);
    if (!Number.isNaN(v)) {
      const clamped = Math.min(100, Math.max(0, v));
      onCandidatesChange(
        candidates.map((c) => (c.id === editingCandidateId ? { ...c, lightness: clamped } : c))
      );
    }
    setEditingCandidateId(null);
  }

  function removeCandidateBeingEdited() {
    if (!editingCandidateId) return;
    onCandidatesChange(candidates.filter((c) => c.id !== editingCandidateId));
    setEditingCandidateId(null);
  }

  // Real colors use their actual hex for contrast (accounts for real hue/chroma), not the gray-probe approximation.
  const realEntriesWithContrast = useMemo<PlannerEntry[]>(
    () =>
      colors.map((c) => {
        const l = labLightness(c.hex);
        return {
          id: c.id,
          name: c.name,
          lightness: l,
          contrast: contrastRatio(c.hex, background),
          hex: c.hex,
          isCandidate: false,
        };
      }),
    [colors, background]
  );

  const candidateEntries = useMemo<PlannerEntry[]>(
    () =>
      candidates.map((c, i) => ({
        id: c.id,
        name: `Candidate ${i + 1}`,
        lightness: c.lightness,
        contrast: contrastForLightness(c.lightness, background),
        hex: grayHexAtLightness(c.lightness),
        isCandidate: true,
      })),
    [candidates, background]
  );

  // Insertion order by default (colors as added, then candidates as added) -
  // matches the reference tool, where "Sort by lightness" is a deliberate
  // action rather than an always-on behavior.
  const entries = useMemo(() => {
    const insertionOrder = [...realEntriesWithContrast, ...candidateEntries];
    return sortedByLightness ? [...insertionOrder].sort((a, b) => b.lightness - a.lightness) : insertionOrder;
  }, [realEntriesWithContrast, candidateEntries, sortedByLightness]);

  const gap = useMemo(() => findLargestGap(entries), [entries]);
  const hoveredIndex = entries.findIndex((e) => e.id === hoveredId);
  const hoveredEntry = hoveredIndex >= 0 ? entries[hoveredIndex] : null;
  const prevEntry = hoveredIndex > 0 ? entries[hoveredIndex - 1] : null;
  const nextEntry = hoveredIndex >= 0 && hoveredIndex < entries.length - 1 ? entries[hoveredIndex + 1] : null;

  /** Whether an existing candidate already sits at (the rounded) lightness `l` - duplicate stops would just overlap on the chart. */
  function hasCandidateAt(l: number): boolean {
    return candidates.some((c) => Math.round(c.lightness) === Math.round(l));
  }

  function addCandidate() {
    const v = parseFloat(draftLightness);
    if (Number.isNaN(v)) return;
    const clamped = Math.min(100, Math.max(0, v));
    if (hasCandidateAt(clamped)) return;
    onCandidatesChange([
      ...candidates,
      { id: `cand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, lightness: clamped },
    ]);
    setDraftLightness('');
  }

  function removeCandidate(id: string) {
    onCandidatesChange(candidates.filter((c) => c.id !== id));
  }

  const draftLightnessValue = parseFloat(draftLightness);
  const isDraftDuplicate =
    !Number.isNaN(draftLightnessValue) && hasCandidateAt(Math.min(100, Math.max(0, draftLightnessValue)));

  // Both optimisers replace only the candidates the *other* optimiser (or a
  // prior run of this one) produced - tagged by the `opt_` id prefix - so
  // clicking one always supersedes whatever the other produced, but any
  // candidate the user added by hand (`cand_` prefix) is left alone even if
  // it was added after the optimiser ran.
  function optimiseByLightness() {
    if (realEntriesWithContrast.length === 0) return;
    const steps = optimizeByLightness(realEntriesWithContrast.map((e) => e.lightness));
    const manual = candidates.filter((c) => !c.id.startsWith('opt_'));
    onCandidatesChange([...manual, ...steps.map((l, i) => ({ id: `opt_l_${Date.now()}_${i}`, lightness: l }))]);
  }

  function optimiseByContrastRatio() {
    if (realEntriesWithContrast.length === 0) return;
    const steps = optimizeByContrast(
      realEntriesWithContrast.map((e) => e.contrast),
      background
    );
    const manual = candidates.filter((c) => !c.id.startsWith('opt_'));
    onCandidatesChange([...manual, ...steps.map((l, i) => ({ id: `opt_c_${Date.now()}_${i}`, lightness: l }))]);
  }

  if (colors.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded border border-dashed border-border text-sm text-ink-faint">
        Add at least one color to plan its lightness distribution.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-raised px-3 py-2">
        <div className="flex items-center gap-1.5">
          <label htmlFor="candidate-lightness" className="text-2xs text-ink-muted">
            Lightness (L*)
          </label>
          <input
            id="candidate-lightness"
            type="number"
            min={0}
            max={100}
            value={draftLightness}
            onChange={(e) => setDraftLightness(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !isDraftDuplicate && addCandidate()}
            placeholder="0-100"
            title={isDraftDuplicate ? 'A candidate already sits at this lightness.' : undefined}
            className={`w-16 rounded border bg-surface px-1.5 py-1 text-2xs tabular text-ink focus:outline-none ${
              isDraftDuplicate ? 'border-warn focus:border-warn' : 'border-border focus:border-accent'
            }`}
          />
          <button
            onClick={addCandidate}
            disabled={isDraftDuplicate}
            className="rounded border border-border-strong px-2 py-1 text-2xs font-medium text-ink transition hover:border-accent hover:text-accent disabled:pointer-events-none disabled:opacity-40"
          >
            Add
          </button>
          {isDraftDuplicate && <span className="text-2xs text-warn">Already added</span>}
        </div>

        <div className="h-4 w-px bg-border" />

        <button
          onClick={optimiseByLightness}
          className="rounded border border-accent-dim px-2 py-1 text-2xs font-medium text-accent transition hover:bg-accent-dim/30"
        >
          Optimise by lightness
        </button>

        <button
          onClick={optimiseByContrastRatio}
          className="rounded border border-warn px-2 py-1 text-2xs font-medium text-warn transition hover:bg-warn/10"
        >
          Optimise by contrast ratio (not recommended)
        </button>

        <div className="basis-full" />

        <button
          onClick={() => setSortedByLightness(true)}
          className="rounded border border-border-strong px-2 py-1 text-2xs font-medium text-ink transition hover:border-accent hover:text-accent"
        >
          Sort
        </button>

        <div className="h-4 w-px bg-border" />

        <LabeledSwitch id="show-wcag" checked={showWcag} onCheckedChange={setShowWcag} label="WCAG thresholds" />
        <LabeledSwitch id="show-table" checked={showTable} onCheckedChange={setShowTable} label="Table view" />

        <div className="ml-auto flex items-center gap-2">
          {candidates.length > 0 && (
            <button
              onClick={() => onCandidatesChange([])}
              className="text-2xs text-ink-faint transition hover:text-warn"
            >
              Clear candidates
            </button>
          )}
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo the last undone lightness change"
            className="rounded border border-border-strong px-2 py-1 text-2xs font-medium text-ink transition hover:border-accent hover:text-accent disabled:pointer-events-none disabled:opacity-40"
          >
            Redo
          </button>
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo the last added/removed lightness - never removes a core brand color"
            className="rounded border border-border-strong px-2 py-1 text-2xs font-medium text-ink transition hover:border-accent hover:text-accent disabled:pointer-events-none disabled:opacity-40"
          >
            Undo
          </button>
        </div>
      </div>

      {gap && (
        <p className="px-1 text-2xs text-ink-muted">
          {gap.gap <= 10 ? (
            'The lightness distribution is well spaced.'
          ) : (
            <>
              Largest gap <strong className="text-ink">{gap.gap.toFixed(0)}</strong> pts, between{' '}
              {gap.upper.name} (L {gap.upper.lightness.toFixed(0)}) and {gap.lower.name} (L{' '}
              {gap.lower.lightness.toFixed(0)}) — a token near{' '}
              <strong className="text-ink">L {gap.midpoint}</strong> would close it.
            </>
          )}
        </p>
      )}

      <div
        ref={chartsContainerRef}
        onMouseMove={handleChartsMouseMove}
        className="relative flex flex-col gap-4"
      >
        <div className="rounded-md border border-border bg-surface-raised px-3 pb-1 pt-3">
          <div className="mb-1 flex items-baseline justify-between">
            <h3 className="text-2xs font-medium text-ink">Lightness</h3>
            <span className="text-2xs text-ink-faint tabular">{entries.length} entries</span>
          </div>
          <StepChart
            entries={entries}
            valueOf={(e) => e.lightness}
            domainMax={100}
            tickStep={20}
            unitLabel="Lightness (L*)"
            lineColor="#5c9bd1"
            hoveredId={hoveredId}
            hoveredIndex={hoveredIndex}
            onHover={setHoveredId}
            onCandidateClick={handleCandidateClick}
          />
        </div>

        <div className="rounded-md border border-border bg-surface-raised px-3 pb-1 pt-3">
          <div className="mb-1 flex items-baseline justify-between">
            <h3 className="text-2xs font-medium text-ink">Contrast ratio</h3>
            <span className="text-2xs text-ink-faint tabular">
              {candidates.length > 0 ? `${candidates.length} candidate${candidates.length > 1 ? 's' : ''}` : ''}
            </span>
          </div>
          <StepChart
            entries={entries}
            valueOf={(e) => e.contrast}
            domainMax={22}
            tickStep={4}
            unitLabel="Contrast ratio"
            lineColor="#7dd3c0"
            hoveredId={hoveredId}
            hoveredIndex={hoveredIndex}
            onHover={setHoveredId}
            onCandidateClick={handleCandidateClick}
            showThresholds={showWcag}
          />
        </div>

        <div className="rounded-md border border-border bg-surface-raised px-3 pb-3 pt-3">
          <h3 className="mb-1 text-2xs font-medium text-ink">Monochromatic preview</h3>
          <div className="flex overflow-hidden rounded-md border border-border-strong">
            {[...entries]
              .sort((a, b) => b.lightness - a.lightness)
              .map((e) => (
                <div
                  key={e.id}
                  className="h-20 flex-1 px-2 pt-2 text-sm font-semibold tabular"
                  style={{
                    backgroundColor: grayHexAtLightness(e.lightness),
                    color: e.lightness >= 50 ? '#1a1a1a' : '#f9f9f8',
                  }}
                >
                  {Math.round(e.lightness)}
                </div>
              ))}
          </div>
        </div>

        {editingCandidateId && editorAnchor ? (
          <div
            className="absolute z-20"
            style={
              editorAnchor.x > editorAnchor.containerWidth / 2
                ? { right: editorAnchor.containerWidth - editorAnchor.x + 14, top: editorAnchor.y - 8 }
                : { left: editorAnchor.x + 14, top: editorAnchor.y - 8 }
            }
          >
            <CandidateEditor
              draft={editDraft}
              onDraftChange={setEditDraft}
              onSave={saveCandidateEdit}
              onRemove={removeCandidateBeingEdited}
              onCancel={() => setEditingCandidateId(null)}
            />
          </div>
        ) : (
          hoveredEntry &&
          mousePos && (
            <div
              className="pointer-events-none absolute z-10"
              style={
                mousePos.x > mousePos.containerWidth / 2
                  ? { right: mousePos.containerWidth - mousePos.x + 14, top: mousePos.y - 8 }
                  : { left: mousePos.x + 14, top: mousePos.y - 8 }
              }
            >
              <Tooltip entry={hoveredEntry} prev={prevEntry} next={nextEntry} background={background} />
            </div>
          )
        )}
      </div>

      {showTable && (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-2xs">
            <thead>
              <tr className="border-b border-border text-ink-faint">
                <th className="px-3 py-2 text-left font-medium uppercase tracking-wide">Entry</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wide">Lightness</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wide">ΔL vs prev</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wide">Contrast</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wide">Type</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {entries.map((e, i) => {
                const prev = i > 0 ? entries[i - 1] : null;
                const dL = prev ? e.lightness - prev.lightness : null;
                return (
                  <tr key={e.id} className="border-b border-border last:border-b-0">
                    <td className="flex items-center gap-2 px-3 py-2 text-ink">
                      <span
                        className="h-2.5 w-2.5 flex-shrink-0 rounded-full border border-border-strong"
                        style={{ backgroundColor: e.hex }}
                        aria-hidden
                      />
                      {e.name}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink">{e.lightness.toFixed(0)}</td>
                    <td className="px-3 py-2 text-right tabular text-ink-muted">
                      {dL === null ? '—' : `${dL > 0 ? '+' : ''}${dL.toFixed(0)}`}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink">{e.contrast.toFixed(2)}:1</td>
                    <td className="px-3 py-2 text-right">
                      {e.isCandidate ? (
                        <span className="font-medium text-warn">Candidate</span>
                      ) : (
                        <span className="text-ink-muted">Core</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {e.isCandidate && (
                        <button
                          onClick={() => removeCandidate(e.id)}
                          aria-label={`Remove ${e.name}`}
                          className="text-ink-faint transition hover:text-warn"
                        >
                          ×
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { GripVertical } from 'lucide-react';
import type { BrandColor, StepNamingMode } from '@/types/color';
import { generateRampAtSteps } from '@/lib/color/ramp';
import { contrastRatio, wcagLevelForText, type WcagLevel } from '@/lib/color/contrast';
import { labLightness, stepIndexLabel } from '@/lib/color/lightnessPlanner';
import { StepNamingModeSelector } from '@/components/StepNamingModeSelector';

interface Props {
  colors: BrandColor[];
  background: string;
  /** Lightness steps to render, derived from the core colors + Lightness Planner candidates (see lib/color/lightnessPlanner.ts). */
  steps: number[];
  /** 'index' shows Tailwind-style 100/200/300..., 'value' shows the step's actual L*. */
  namingMode: StepNamingMode;
  /**
   * Drag-to-reorder for the rows below - repositions `id` to sit at `toId`'s
   * current index. Core and secondary colors can be freely interleaved here;
   * the left sidebar keeps them in two separate sections regardless (see
   * AppShell's `allColors` / `movePaletteItem`). Omit to render read-only.
   */
  onReorder?: (id: string, toId: string) => void;
}

interface StepCell {
  step: number;
  /** What's actually shown on the swatch - depends on `namingMode`. */
  label: string;
  hex: string;
  ratio: number;
  level: WcagLevel;
  /** True if this step matches the color's own original (base) lightness, rather than a generated tint/shade. */
  isOrigin: boolean;
}

const LEVEL_LABEL: Record<WcagLevel, string> = {
  fail: 'Fail',
  'AA-large': 'AA',
  AA: 'AA',
  AAA: 'AAA',
};

const LEVEL_COLOR: Record<WcagLevel, string> = {
  fail: 'text-warn',
  'AA-large': 'text-ink-faint',
  AA: 'text-ink',
  AAA: 'text-accent',
};

const LEVEL_DOT_COLOR: Record<WcagLevel, string> = {
  fail: 'bg-warn',
  'AA-large': 'bg-ink-faint',
  AA: 'bg-ink',
  AAA: 'bg-accent',
};

/** Same WCAG 2 thresholds as `wcagLevelForText` (lib/color/contrast.ts), for the legend below the description copy. */
const LEVEL_LEGEND: { level: WcagLevel; label: string; threshold: string }[] = [
  { level: 'fail', label: 'Fail', threshold: '< 3:1' },
  { level: 'AA-large', label: 'AA large', threshold: '≥ 3:1' },
  { level: 'AA', label: 'AA', threshold: '≥ 4.5:1' },
  { level: 'AAA', label: 'AAA', threshold: '≥ 7:1' },
];

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-4">
      {LEVEL_LEGEND.map(({ level, label, threshold }) => (
        <div key={level} className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${LEVEL_DOT_COLOR[level]}`} aria-hidden />
          <span className={`font-mono text-2xs font-bold ${LEVEL_COLOR[level]}`}>{label}</span>
          <span className="font-mono text-2xs text-ink-faint">{threshold}</span>
        </div>
      ))}
    </div>
  );
}

/** Relative luminance threshold for picking readable text over a swatch. */
function isLight(hex: string): boolean {
  const v = hex.replace('#', '');
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.6;
}

function Cell({ cell }: { cell: StepCell }) {
  const textColor = isLight(cell.hex) ? '#1a1a1a' : '#f9f9f8';
  return (
    <div
      className="relative flex w-[71px] flex-shrink-0 flex-col gap-0.5 px-2.5 py-2"
      style={{
        backgroundColor: cell.hex,
        color: textColor,
        boxShadow: cell.isOrigin ? `inset 0 0 0 2px ${textColor}` : undefined,
      }}
      aria-label={`${cell.label}, lightness ${cell.step}, ${cell.hex}, contrast ${cell.ratio.toFixed(2)}:1, ${LEVEL_LABEL[cell.level]}${cell.isOrigin ? ', original brand color' : ''}`}
    >
      {cell.isOrigin && (
        <span
          className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: textColor }}
          title="Original brand color value"
          aria-hidden
        />
      )}
      <div className="text-lg font-bold leading-none">{cell.label}</div>
      <div className="whitespace-nowrap font-mono text-xs font-semibold">{cell.hex}</div>
      <div className="whitespace-nowrap font-mono text-xs font-bold">{cell.ratio.toFixed(2)}:1</div>
      <div className={`whitespace-nowrap font-mono text-xs font-bold ${LEVEL_COLOR[cell.level]}`}>
        {LEVEL_LABEL[cell.level]}
      </div>
    </div>
  );
}

function ColorRow({
  color,
  background,
  steps,
  namingMode,
  isFirst,
  onReorder,
  isDragged,
  isDragOver,
  onDragStartRow,
  onDragEndRow,
  onDragOverRow,
  onDragLeaveRow,
  onDropRow,
}: {
  color: BrandColor;
  background: string;
  steps: number[];
  namingMode: StepNamingMode;
  isFirst: boolean;
  onReorder?: (id: string, toId: string) => void;
  isDragged: boolean;
  isDragOver: boolean;
  onDragStartRow: () => void;
  onDragEndRow: () => void;
  onDragOverRow: () => void;
  onDragLeaveRow: () => void;
  onDropRow: () => void;
}) {
  const cells = useMemo<StepCell[]>(() => {
    const ramp = generateRampAtSteps(color.hex, steps);
    const originStep = Math.round(labLightness(color.hex));
    return steps.map((step, i) => {
      const isOrigin = step === originStep;
      // The origin step is the core brand color itself - use its exact hex
      // rather than the ramp's regenerated approximation (rounding the step
      // to a whole L* and reconstructing via LCh->RGB doesn't reproduce the
      // original hex bit-for-bit).
      const hex = isOrigin ? color.hex : ramp[i];
      const ratio = contrastRatio(hex, background);
      const label = namingMode === 'index' ? String(stepIndexLabel(i)) : String(step);
      return { step, label, hex, ratio, level: wcagLevelForText(ratio), isOrigin };
    });
  }, [color.hex, background, steps, namingMode]);

  return (
    <div
      className={`group flex transition-opacity ${isFirst ? '' : 'border-t border-border'} ${
        isDragged ? 'opacity-40' : ''
      } ${isDragOver ? 'ring-2 ring-inset ring-accent' : ''}`}
      onDragOver={(e) => {
        if (!onReorder) return;
        e.preventDefault();
        onDragOverRow();
      }}
      onDragLeave={onDragLeaveRow}
      onDrop={(e) => {
        if (!onReorder) return;
        e.preventDefault();
        onDropRow();
      }}
    >
      <div className="sticky left-0 z-10 flex w-32 flex-shrink-0 items-center gap-1.5 bg-surface pl-1 pr-3 py-2">
        {onReorder && (
          <div
            draggable
            onDragStart={(e) => {
              onDragStartRow();
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={onDragEndRow}
            aria-label={`Reorder ${color.name}`}
            className="flex flex-shrink-0 cursor-grab items-center text-ink-faint opacity-0 transition active:cursor-grabbing group-hover:opacity-70"
          >
            <GripVertical className="size-3.5" />
          </div>
        )}
        <div className="flex min-w-0 flex-col justify-center">
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 flex-shrink-0 rounded-full border border-border-strong"
              style={{ backgroundColor: color.hex }}
              aria-hidden
            />
            <span className="truncate text-xs font-semibold text-ink">{color.name}</span>
          </div>
          <div className="mt-1 font-mono text-2xs text-ink-muted">Base — {color.hex}</div>
        </div>
      </div>
      <div className="flex">
        {cells.map((cell) => (
          <Cell key={cell.step} cell={cell} />
        ))}
      </div>
    </div>
  );
}

/**
 * Generates a tint/shade ramp per palette color (see lib/color/ramp.ts) at
 * the lightness steps derived from the core brand colors + Lightness
 * Planner candidates (lib/color/lightnessPlanner.ts), and shows WCAG
 * contrast + pass/fail level for every step against the project background
 * - the "Phase 2: WCAG AA/AAA pass/fail table" item from the README
 * roadmap, expanded into a full tonal scale per color rather than just the
 * base value.
 */
export function LightnessContrastSteps({ colors, background, steps, namingMode, onReorder }: Props) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  if (colors.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded border border-dashed border-border text-sm text-ink-faint">
        Add at least one color to see its tint/shade ramp.
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <p className="text-2xs text-ink-faint">
        Your palette is generated from your core colours and lightness scale, creating consistent, predictable
        colours with built-in accessibility. The highlighted swatch indicates the default colour for each palette.
        {onReorder && ' Drag a row by its handle to reorder.'}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Legend />
        <StepNamingModeSelector />
      </div>
      <div className="overflow-x-auto rounded-md border border-border">
        {colors.map((color, i) => (
          <ColorRow
            key={color.id}
            color={color}
            background={background}
            steps={steps}
            namingMode={namingMode}
            isFirst={i === 0}
            onReorder={onReorder}
            isDragged={draggedId === color.id}
            isDragOver={dragOverId === color.id && draggedId !== color.id}
            onDragStartRow={() => setDraggedId(color.id)}
            onDragEndRow={() => {
              setDraggedId(null);
              setDragOverId(null);
            }}
            onDragOverRow={() => setDragOverId(color.id)}
            onDragLeaveRow={() => setDragOverId((id) => (id === color.id ? null : id))}
            onDropRow={() => {
              if (draggedId && draggedId !== color.id) onReorder?.(draggedId, color.id);
              setDraggedId(null);
              setDragOverId(null);
            }}
          />
        ))}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { clampChroma, converter, formatHex } from 'culori';
import { Pencil, Check, GripVertical } from 'lucide-react';
import { useProjectStore } from '@/store/useProjectStore';
import { activeBackground } from '@/types/color';
import type { BrandColor, ColorReadout, Project, SecondaryAnchor, SecondaryColor } from '@/types/color';
import { readableTextColor, contrastRatio } from '@/lib/color/contrast';
import { resolvePaletteOrder } from '@/lib/color/paletteOrder';
import { anchorOptions, resolveSecondaryColor, type AnchorOption } from '@/lib/color/secondaryColors';
import { normalizeToHex } from '@/lib/color/parse';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ColorPicker } from '@/components/ui/color-picker';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface Props {
  readouts: ColorReadout[];
}

interface EditableSwatchRowProps {
  color: BrandColor;
  onDone: () => void;
}

const HUE_TRACK_GRADIENT = {
  background:
    'linear-gradient(to right, hsl(0,90%,55%), hsl(60,90%,55%), hsl(120,90%,55%), hsl(180,90%,55%), hsl(240,90%,55%), hsl(300,90%,55%), hsl(360,90%,55%))',
};

const CHROMA_MAX = 150;
/** Lightness the hue slider's own preview swatch renders at - independent of any anchor, just for picking a hue. */
const HUE_PREVIEW_LIGHTNESS = 55;

const toLch = converter('lch');

/** Renders a hue+chroma pair at the fixed preview lightness, gamut-clamped - used when the Hue/Chroma sliders move directly (not via the swatch picker itself, see its own full-fidelity value below). */
function previewHexFor(hue: number, chroma: number): string {
  const clamped = clampChroma({ mode: 'lch', l: HUE_PREVIEW_LIGHTNESS, c: chroma, h: hue }, 'lch', 'rgb');
  return formatHex(clamped);
}

function anchorKey(a: SecondaryAnchor): string {
  return `${a.source}:${a.refId}`;
}

function parseAnchorKey(key: string): SecondaryAnchor | undefined {
  const sep = key.indexOf(':');
  if (sep === -1) return undefined;
  const source = key.slice(0, sep);
  const refId = key.slice(sep + 1);
  if ((source === 'color' || source === 'candidate') && refId) return { source, refId };
  return undefined;
}

/** Replaces a swatch band while editing: name + value inputs, committing on blur/Enter (same pattern as BackgroundSelector). */
function EditableSwatchRow({ color, onDone }: EditableSwatchRowProps) {
  const updateColorName = useProjectStore((s) => s.updateColorName);
  const updateColorValue = useProjectStore((s) => s.updateColorValue);

  const [draftName, setDraftName] = useState(color.name);
  const [draftHex, setDraftHex] = useState(color.hex);
  const [error, setError] = useState<string | null>(null);

  function commitName() {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== color.name) updateColorName(color.id, trimmed);
  }

  function commitHex(rawInput: string) {
    if (rawInput === color.hex) return;
    const result = updateColorValue(color.id, rawInput);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
  }

  return (
    <div className="flex flex-col gap-2 border-t border-canvas bg-surface-raised px-3 py-3 first:border-t-0">
      <Input
        value={draftName}
        onChange={(e) => setDraftName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => e.key === 'Enter' && commitName()}
        placeholder="Name"
        className="text-sm"
        autoFocus
      />
      <div className="flex items-stretch gap-2">
        <ColorPicker
          value={draftHex}
          onChange={(hex) => {
            setDraftHex(hex);
            commitHex(hex);
          }}
        />
        <Input
          value={draftHex}
          onChange={(e) => {
            setDraftHex(e.target.value);
            if (error) setError(null);
          }}
          onBlur={() => commitHex(draftHex)}
          onKeyDown={(e) => e.key === 'Enter' && commitHex(draftHex)}
          placeholder="#000000"
          className="flex-1 font-mono"
        />
        <Button variant="outline" size="icon" onClick={onDone} aria-label="Done editing">
          <Check className="size-4" />
        </Button>
      </div>
      {error && <p className="text-2xs text-destructive">{error}</p>}
    </div>
  );
}

/** Small "reduced to fit sRGB" marker - same dot-badge idiom as the "original brand color" marker in LightnessContrastSteps.tsx, recolored with the `warn` token instead of introducing a new pill component. */
function GamutWarningDot() {
  return (
    <span
      className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-warn"
      title="Requested chroma exceeds sRGB at this lightness - showing the maximum in-gamut chroma instead."
      aria-hidden
    />
  );
}

function AnchorSelect({
  options,
  value,
  onChange,
  disabled,
  id,
  ariaLabel,
}: {
  options: AnchorOption[];
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} className="w-full">
        <SelectValue placeholder="Choose a lightness value" />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={anchorKey(o.anchor)} value={anchorKey(o.anchor)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Shown in place of a color band when a secondary color's anchor (its core color or candidate) has been deleted - kept in the list rather than dropped, per the "don't lose the user's chroma work" behavior. */
function OrphanRow({
  label,
  options,
  onReanchor,
  onRemove,
}: {
  label: string;
  options: AnchorOption[];
  onReanchor: (anchor: SecondaryAnchor) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-canvas border-dashed bg-surface px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-ink-faint">{label} — no lightness (source removed)</span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          className="flex-shrink-0 text-ink-faint transition hover:text-warn"
        >
          ×
        </button>
      </div>
      {options.length > 0 && (
        <AnchorSelect
          options={options}
          value=""
          ariaLabel={`Re-anchor ${label} to a lightness value`}
          onChange={(key) => {
            const anchor = parseAnchorKey(key);
            if (anchor) onReanchor(anchor);
          }}
        />
      )}
    </div>
  );
}

/** Replaces a secondary swatch band while editing: hue, default lightness, and chroma, committing live as each control moves (no separate Save step - same immediate-commit feel as BackgroundSelector's color picker). */
function EditableSecondaryRow({
  secondary,
  project,
  options,
  onUpdate,
  onDone,
}: {
  secondary: SecondaryColor;
  project: Project;
  options: AnchorOption[];
  onUpdate: (updates: Partial<Pick<SecondaryColor, 'hue' | 'chroma' | 'anchor'>>) => void;
  onDone: () => void;
}) {
  const resolved = resolveSecondaryColor(secondary, project);

  return (
    <div className="flex flex-col gap-3 border-t border-canvas bg-surface-raised px-3 py-3 first:border-t-0">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold text-ink">{secondary.name}</span>
        <Button variant="outline" size="icon" onClick={onDone} aria-label="Done editing">
          <Check className="size-4" />
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-2xs uppercase tracking-wide text-ink-faint">Hue</Label>
          <span className="font-mono text-2xs text-ink-muted">{Math.round(secondary.hue)}°</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="h-8 w-8 flex-shrink-0 rounded-md border border-input"
            style={{ backgroundColor: resolved?.hex ?? '#808080' }}
            aria-hidden
          />
          <Slider
            value={[secondary.hue]}
            onValueChange={([v]) => onUpdate({ hue: v })}
            min={0}
            max={360}
            step={1}
            trackStyle={HUE_TRACK_GRADIENT}
            aria-label="Hue"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-2xs uppercase tracking-wide text-ink-faint">Chroma</Label>
          <span className="font-mono text-2xs text-ink-muted">{Math.round(secondary.chroma)}</span>
        </div>
        <Slider
          value={[secondary.chroma]}
          onValueChange={([v]) => onUpdate({ chroma: v })}
          min={0}
          max={CHROMA_MAX}
          step={1}
          aria-label="Chroma"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-2xs uppercase tracking-wide text-ink-faint">Anchored to</Label>
        <AnchorSelect
          options={options}
          value={secondary.anchor ? anchorKey(secondary.anchor) : ''}
          onChange={(key) => {
            const anchor = parseAnchorKey(key);
            if (anchor) onUpdate({ anchor });
          }}
        />
      </div>
    </div>
  );
}

/** One secondary color swatch, rendered with the same full-band styling as a core color. */
function SecondarySwatchRow({
  secondary,
  project,
  background,
  options,
  onEdit,
  onRemove,
  onReanchor,
}: {
  secondary: SecondaryColor;
  project: Project;
  background: string;
  options: AnchorOption[];
  onEdit: () => void;
  onRemove: () => void;
  onReanchor: (anchor: SecondaryAnchor) => void;
}) {
  const resolved = resolveSecondaryColor(secondary, project);

  if (!resolved) {
    return <OrphanRow label={secondary.name} options={options} onReanchor={onReanchor} onRemove={onRemove} />;
  }

  const textColor = readableTextColor(resolved.hex);
  const ratio = contrastRatio(resolved.hex, background);

  return (
    <div
      className="group relative flex h-14 flex-col justify-center border-t border-canvas px-3 py-2"
      style={{ backgroundColor: resolved.hex, color: textColor }}
      title={`${secondary.name} · ${resolved.hex} · L ${resolved.lightness.toFixed(1)} · ${ratio.toFixed(2)}:1${resolved.isClamped ? ' · chroma capped for sRGB' : ''}`}
    >
      {resolved.isClamped && <GamutWarningDot />}
      <span className="truncate text-sm font-semibold">{secondary.name}</span>
      <span className="truncate font-mono text-2xs opacity-80">{resolved.hex}</span>
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 opacity-0 transition group-hover:opacity-100">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onEdit}
          aria-label={`Edit ${secondary.name}`}
          className="rounded-full bg-black/30 text-white hover:bg-black/50 hover:text-white"
        >
          <Pencil className="size-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onRemove}
          aria-label={`Remove ${secondary.name}`}
          className="rounded-full bg-black/30 text-white hover:bg-black/50 hover:text-white"
        >
          ×
        </Button>
      </div>
    </div>
  );
}

/**
 * Left-sidebar card content: add-color form on top, the resulting palette
 * rendered as stacked full-bleed color bands underneath. Deliberately owns
 * no outer border/rounding/background of its own - AppShell wraps this
 * together with BackgroundSelector in one sticky card so the two share a
 * single border and a divider between them. Only the swatch list itself
 * scrolls (`min-h-0` + `overflow-y-auto` below) so an unbounded number of
 * colors can't grow the sidebar past the viewport.
 *
 * Two add-forms share this panel via `formMode`: "Core colors" (hex input,
 * unchanged) and "Secondary colors" (hue + chroma, lightness inherited live
 * from an existing core color or planner candidate - see
 * lib/color/secondaryColors.ts). Both feed the same swatch list below, and
 * secondary colors are projected into plain `BrandColor`s for the Lightness
 * Planner / Palette / 3D tabs in AppShell, so those never need to know a
 * color came from hue+chroma instead of hex.
 */
export function PaletteBanner({ readouts }: Props) {
  const project = useProjectStore((s) => s.project);
  const addColor = useProjectStore((s) => s.addColor);
  const removeColor = useProjectStore((s) => s.removeColor);
  const moveColor = useProjectStore((s) => s.moveColor);

  const addSecondaryColor = useProjectStore((s) => s.addSecondaryColor);
  const removeSecondaryColor = useProjectStore((s) => s.removeSecondaryColor);
  const updateSecondaryColor = useProjectStore((s) => s.updateSecondaryColor);

  const background = activeBackground(project);

  const [formMode, setFormMode] = useState<'core' | 'secondary'>('core');

  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSecondaryId, setEditingSecondaryId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [secName, setSecName] = useState('');
  const [secHue, setSecHue] = useState(0);
  const [secChroma, setSecChroma] = useState(40);
  const [secAnchorKey, setSecAnchorKey] = useState('');
  const [secError, setSecError] = useState<string | null>(null);
  const [secRefHex, setSecRefHex] = useState('');
  const [secRefError, setSecRefError] = useState<string | null>(null);
  // The swatch's own displayed hex - kept as its own state (rather than
  // re-derived from secHue/secChroma on every render) so a live drag inside
  // the picker's popover round-trips exactly what the user picked. Feeding
  // a re-normalized (fixed-lightness) hex back into the controlled picker
  // on every onChange made it fight the user's own cursor - it would snap
  // back to the fixed preview lightness mid-drag, blocking movement in
  // whichever direction changed lightness.
  const [secSwatchHex, setSecSwatchHex] = useState(() => previewHexFor(0, 40));

  const options = useMemo(() => anchorOptions(project), [project]);

  // Same shared order the Palette tab drags against (lib/color/paletteOrder.ts),
  // filtered down to just the secondary colors - so reordering a secondary
  // color relative to another one in the Palette tab is reflected here too,
  // even though this section itself has no drag handles of its own yet.
  const orderedSecondaryColors = useMemo(() => {
    const order = resolvePaletteOrder(project);
    const byId = new Map(project.secondaryColors.map((s) => [s.id, s]));
    return order.map((id) => byId.get(id)).filter((s): s is SecondaryColor => !!s);
  }, [project]);

  // Secondary colors whose anchor was deleted - kept in the list rather than
  // dropped, but easy to lose track of if you're not currently scrolled to
  // them, so the mode switcher below surfaces a count.
  const orphanCount = useMemo(
    () => project.secondaryColors.filter((s) => s.anchor === null).length,
    [project.secondaryColors]
  );

  // Keep the anchor selection pointed at a still-valid option (defaulting to
  // the lightest step) as colors/candidates come and go.
  useEffect(() => {
    if (options.some((o) => anchorKey(o.anchor) === secAnchorKey)) return;
    setSecAnchorKey(options.length > 0 ? anchorKey(options[0].anchor) : '');
  }, [options, secAnchorKey]);

  /**
   * Samples a reference hex into hue + chroma, and picks whichever anchor
   * option's L* is closest to the reference's own lightness. Shared by the
   * hue swatch's picker popover (live, on every drag) and the hex text
   * input below it (on blur/Enter) - both just call this with a hex string.
   * Sets `secSwatchHex` to the exact hex passed in (not re-derived at the
   * fixed preview lightness) so a live drag inside the picker round-trips
   * losslessly and never fights the user's cursor.
   */
  function commitReferenceHex(rawInput: string) {
    if (!rawInput.trim()) {
      setSecRefError(null);
      return;
    }
    const hex = normalizeToHex(rawInput);
    if (!hex) {
      setSecRefError(`Couldn't parse "${rawInput}" as a color.`);
      return;
    }
    setSecRefHex(hex);
    setSecSwatchHex(hex);
    if (options.length === 0) {
      setSecRefError(null);
      return;
    }

    const lch = toLch(hex);
    const hue = lch?.h ?? secHue;
    const chroma = Math.min(CHROMA_MAX, Math.max(0, lch?.c ?? 0));
    const lightness = lch?.l ?? 0;

    let closest = options[0];
    for (const o of options) {
      if (Math.abs(o.lightness - lightness) < Math.abs(closest.lightness - lightness)) closest = o;
    }

    setSecHue(hue);
    setSecChroma(chroma);
    setSecAnchorKey(anchorKey(closest.anchor));
    setSecRefError(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;

    const result = addColor(value, name);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setName('');
    setValue('');
    setError(null);
  }

  function handleSecondarySubmit(e: React.FormEvent) {
    e.preventDefault();
    const anchor = parseAnchorKey(secAnchorKey);
    if (!anchor) {
      setSecError('Choose a lightness value to anchor to.');
      return;
    }

    const result = addSecondaryColor({ name: secName, hue: secHue, chroma: secChroma, anchor });
    if (!result.ok) {
      setSecError(result.error);
      return;
    }
    setSecName('');
    setSecError(null);
    setSecRefHex('');
    setSecRefError(null);
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex-shrink-0 p-4">
        <div className="mb-3 flex rounded-md border border-border-strong p-0.5">
          <button
            type="button"
            onClick={() => setFormMode('core')}
            className={`flex-1 rounded-sm px-2 py-1 text-2xs font-medium transition ${
              formMode === 'core' ? 'bg-surface-raised text-ink' : 'text-ink-faint hover:text-ink'
            }`}
          >
            Core colors
          </button>
          <button
            type="button"
            onClick={() => setFormMode('secondary')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-sm px-2 py-1 text-2xs font-medium transition ${
              formMode === 'secondary' ? 'bg-surface-raised text-ink' : 'text-ink-faint hover:text-ink'
            }`}
          >
            Secondary colors
            {orphanCount > 0 && (
              <span
                className="flex h-4 min-w-4 items-center justify-center rounded-full bg-warn px-1 text-[10px] font-bold text-canvas"
                title={`${orphanCount} secondary color${orphanCount === 1 ? '' : 's'} need${orphanCount === 1 ? 's' : ''} a new anchor`}
              >
                {orphanCount}
              </span>
            )}
          </button>
        </div>

        {formMode === 'core' ? (
          <>
            <p className="text-2xs text-ink-faint">
              Lightness is calculated automatically from the color you enter.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="color-name" className="text-2xs uppercase tracking-wide text-ink-faint">
                  Name
                </Label>
                <Input
                  id="color-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Signal Pink"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="color-value" className="text-2xs uppercase tracking-wide text-ink-faint">
                  Value
                </Label>
                <div className="flex items-stretch gap-2">
                  <ColorPicker
                    value={value}
                    onChange={(hex) => {
                      setValue(hex);
                      if (error) setError(null);
                    }}
                  />
                  <Input
                    id="color-value"
                    value={value}
                    onChange={(e) => {
                      setValue(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="#7A45FF"
                    className="flex-1 font-mono"
                  />
                </div>
              </div>

              {error && <p className="text-2xs text-destructive">{error}</p>}

              <Button type="submit" variant="outline" className="w-full">
                Add
              </Button>
            </form>
          </>
        ) : (
          <>
            <p className="text-2xs text-ink-faint">
              Add secondary colours after finalising your lightness planner. They’ll inherit your core lightness
              scale.
            </p>

            {options.length === 0 ? (
              <p className="mt-4 text-2xs text-ink-faint">Add a core color first to anchor a secondary color to.</p>
            ) : (
              <form onSubmit={handleSecondarySubmit} className="mt-4 flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="secondary-name" className="text-2xs uppercase tracking-wide text-ink-faint">
                    Name
                  </Label>
                  <Input
                    id="secondary-name"
                    value={secName}
                    onChange={(e) => setSecName(e.target.value)}
                    placeholder="e.g. Accent"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-2xs uppercase tracking-wide text-ink-faint">Hue</Label>
                    <span className="font-mono text-2xs text-ink-muted">{Math.round(secHue)}°</span>
                  </div>
                  <div className="flex items-stretch gap-2">
                    <ColorPicker
                      value={secSwatchHex}
                      onChange={(hex) => commitReferenceHex(hex)}
                    />
                    <Input
                      value={secRefHex}
                      onChange={(e) => {
                        setSecRefHex(e.target.value);
                        if (secRefError) setSecRefError(null);
                      }}
                      onBlur={() => commitReferenceHex(secRefHex)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitReferenceHex(secRefHex);
                        }
                      }}
                      aria-label="Reference colour hex"
                      placeholder="Or type a hex to sample, e.g. #7A45FF"
                      className="flex-1 font-mono text-2xs"
                    />
                  </div>
                  <p className="text-2xs text-ink-faint">
                    Sample a color to match its hue, chroma, and nearest lightness.
                  </p>
                  <Slider
                    value={[secHue]}
                    onValueChange={([v]) => {
                      setSecHue(v);
                      setSecSwatchHex(previewHexFor(v, secChroma));
                    }}
                    min={0}
                    max={360}
                    step={1}
                    trackStyle={HUE_TRACK_GRADIENT}
                    aria-label="Hue"
                  />
                  {secRefError && <p className="text-2xs text-destructive">{secRefError}</p>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-2xs uppercase tracking-wide text-ink-faint">Chroma</Label>
                    <span className="font-mono text-2xs text-ink-muted">{Math.round(secChroma)}</span>
                  </div>
                  <Slider
                    value={[secChroma]}
                    onValueChange={([v]) => {
                      setSecChroma(v);
                      setSecSwatchHex(previewHexFor(secHue, v));
                    }}
                    min={0}
                    max={CHROMA_MAX}
                    step={1}
                    aria-label="Chroma"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="secondary-anchor" className="text-2xs uppercase tracking-wide text-ink-faint">
                    Anchored to
                  </Label>
                  <AnchorSelect id="secondary-anchor" options={options} value={secAnchorKey} onChange={setSecAnchorKey} />
                </div>

                {secError && <p className="text-2xs text-destructive">{secError}</p>}

                <Button type="submit" variant="outline" className="w-full" disabled={!secAnchorKey}>
                  Add
                </Button>
              </form>
            )}
          </>
        )}
      </div>

      <div className="flex min-h-14 flex-1 flex-col overflow-y-auto border-t border-border">
        {readouts.length === 0 && project.secondaryColors.length === 0 ? (
          <p className="px-4 py-6 text-center text-2xs text-ink-faint">No colors yet — add one above.</p>
        ) : (
          <>
            {readouts.map((r) =>
              editingId === r.color.id ? (
                <EditableSwatchRow key={r.color.id} color={r.color} onDone={() => setEditingId(null)} />
              ) : (
                <div
                  key={r.color.id}
                  className={`group relative flex h-14 flex-col justify-center border-t border-canvas py-2 pl-7 pr-3 first:border-t-0 transition-opacity ${
                    draggedId === r.color.id ? 'opacity-40' : ''
                  } ${dragOverId === r.color.id && draggedId !== r.color.id ? 'ring-2 ring-inset ring-accent' : ''}`}
                  style={{ backgroundColor: r.color.hex, color: readableTextColor(r.color.hex) }}
                  title={`${r.color.name} · ${r.color.hex} · L ${r.lightness.toFixed(1)} · ${r.contrast.toFixed(2)}:1`}
                  onDragOver={(e) => {
                    if (!draggedId) return;
                    e.preventDefault();
                    setDragOverId(r.color.id);
                  }}
                  onDragLeave={() => setDragOverId((id) => (id === r.color.id ? null : id))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedId && draggedId !== r.color.id) moveColor(draggedId, r.color.id);
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                >
                  <div
                    draggable
                    onDragStart={(e) => {
                      setDraggedId(r.color.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    aria-label={`Reorder ${r.color.name}`}
                    className="absolute left-1.5 top-1/2 flex -translate-y-1/2 cursor-grab items-center opacity-0 transition active:cursor-grabbing group-hover:opacity-70"
                  >
                    <GripVertical className="size-4" />
                  </div>
                  <span className="truncate text-sm font-semibold">{r.color.name}</span>
                  <span className="truncate font-mono text-2xs opacity-80">{r.color.hex}</span>
                  <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setEditingId(r.color.id)}
                      aria-label={`Edit ${r.color.name}`}
                      className="rounded-full bg-black/30 text-white hover:bg-black/50 hover:text-white"
                    >
                      <Pencil className="size-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => removeColor(r.color.id)}
                      aria-label={`Remove ${r.color.name}`}
                      className="rounded-full bg-black/30 text-white hover:bg-black/50 hover:text-white"
                    >
                      ×
                    </Button>
                  </div>
                </div>
              )
            )}

            {project.secondaryColors.length > 0 && (
              <>
                <div className="border-t border-border bg-surface-raised/60 px-4 py-1.5 text-2xs font-semibold uppercase tracking-wide text-ink-faint">
                  Secondary colors
                </div>
                {orderedSecondaryColors.map((secondary) =>
                  editingSecondaryId === secondary.id ? (
                    <EditableSecondaryRow
                      key={secondary.id}
                      secondary={secondary}
                      project={project}
                      options={options}
                      onUpdate={(updates) => updateSecondaryColor(secondary.id, updates)}
                      onDone={() => setEditingSecondaryId(null)}
                    />
                  ) : (
                    <SecondarySwatchRow
                      key={secondary.id}
                      secondary={secondary}
                      project={project}
                      background={background}
                      options={options}
                      onEdit={() => setEditingSecondaryId(secondary.id)}
                      onRemove={() => removeSecondaryColor(secondary.id)}
                      onReanchor={(anchor) => updateSecondaryColor(secondary.id, { anchor })}
                    />
                  )
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

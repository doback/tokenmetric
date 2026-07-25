import { useState } from 'react';
import { Pencil, Check, GripVertical } from 'lucide-react';
import { useProjectStore } from '@/store/useProjectStore';
import type { BrandColor, ColorReadout } from '@/types/color';
import { readableTextColor } from '@/lib/color/contrast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ColorPicker } from '@/components/ui/color-picker';
import { DevNumberBadge } from '@/components/DevNumberBadge';

interface Props {
  readouts: ColorReadout[];
}

interface EditableSwatchRowProps {
  color: BrandColor;
  onDone: () => void;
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

/**
 * Left-sidebar card content: add-color form on top, the resulting palette
 * rendered as stacked full-bleed color bands underneath. Deliberately owns
 * no outer border/rounding/background of its own - AppShell wraps this
 * together with BackgroundSelector in one sticky card so the two share a
 * single border and a divider between them. Only the swatch list itself
 * scrolls (`min-h-0` + `overflow-y-auto` below) so an unbounded number of
 * colors can't grow the sidebar past the viewport.
 */
export function PaletteBanner({ readouts }: Props) {
  const addColor = useProjectStore((s) => s.addColor);
  const removeColor = useProjectStore((s) => s.removeColor);
  const moveColor = useProjectStore((s) => s.moveColor);

  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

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

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <DevNumberBadge n={1} />
      <div className="flex-shrink-0 p-4">
        <h1 className="text-sm font-semibold text-ink">Add your core brand colors</h1>
        <p className="mt-1 text-2xs text-ink-faint">
          These are your core brand colors, add them here and they will populate below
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
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-border">
        {readouts.length === 0 ? (
          <p className="px-4 py-6 text-center text-2xs text-ink-faint">No colors yet — add one above.</p>
        ) : (
          readouts.map((r) =>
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
          )
        )}
      </div>
    </div>
  );
}

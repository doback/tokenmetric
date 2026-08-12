import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { GripVertical, Pencil } from 'lucide-react';
import type { AnalyseSwatch } from '@/types/analyse';
import { useAnalyseStore } from '@/store/useAnalyseStore';
import { readableTextColor } from '@/lib/color/contrast';
import { labLightness } from '@/lib/color/lightnessPlanner';
import { normalizeToHex } from '@/lib/color/parse';
import { scanImageForColorScales, type ScannedToken } from '@/lib/color/imageHexScan';
import { parseImportedPalette } from '@/lib/color/paletteImport';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LabeledSwitch } from '@/components/LabeledSwitch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

/** Same "reduced/flagged" dot-badge idiom used across the app (GamutWarningDot in PaletteBanner, the origin marker in Create's own Palette cells) - here it flags a hex that failed to parse. */
function ErrorDot({ message }: { message: string }) {
  return (
    <span
      className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-warn"
      title={message}
      aria-hidden
    />
  );
}

/** Wraps any destructive trigger with an "are you sure?" confirmation before actually calling `onConfirm`. Exported so AnalyseWorkspace's "Clear all" can reuse the same pattern instead of a second implementation. */
export function ConfirmDeleteDialog({
  trigger,
  title,
  description,
  actionLabel = 'Delete',
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{actionLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Modal for creating a set: a required name plus an optional free-form field for pasting in any number of hex values at once - each is parsed and turned into a swatch, invalid ones are silently skipped, and leaving it blank just creates an empty set. */
function AddSetDialog({ trigger }: { trigger: ReactNode }) {
  const createSet = useAnalyseStore((s) => s.createSet);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [hexText, setHexText] = useState('');

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setName('');
      setHexText('');
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const tokenInputs = hexText
      .split(/[\s,]+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .map((hex) => ({ hex }));
    createSet(name.trim(), tokenInputs);
    handleOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add color scale</DialogTitle>
          <DialogDescription>Name the color scale, then optionally paste in the tokens it should start with.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-set-name">Name</Label>
            <Input
              id="add-set-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Primary"
              autoFocus
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-set-hexes">Tokens (optional)</Label>
            <textarea
              id="add-set-hexes"
              value={hexText}
              onChange={(e) => setHexText(e.target.value)}
              placeholder={'#7A45FF, #00C2A8\nor one per line'}
              rows={4}
              className="w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-xs outline-none placeholder:font-sans placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <p className="text-2xs text-ink-faint">
              Separate multiple tokens with a comma, space, or new line. Leave blank to create an empty color scale.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Add color scale
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ScannedGroupDraft {
  id: string;
  name: string;
  /** One token per line, as "name: hex" (or bare "hex" when no name was found) - parsed back out on submit. */
  tokensText: string;
}

function formatTokensText(tokens: ScannedToken[]): string {
  return tokens.map((t) => (t.name ? `${t.name}: ${t.hex}` : t.hex)).join('\n');
}

function parseTokensText(text: string): { hex: string; name?: string }[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const colonIndex = line.indexOf(':');
      if (colonIndex === -1) return { hex: line };
      return { name: line.slice(0, colonIndex).trim(), hex: line.slice(colonIndex + 1).trim() };
    });
}

/**
 * Standalone modal for building color scales from an image instead of
 * typing them in - upload or paste a reference-chart screenshot, OCR (see
 * lib/color/imageHexScan.ts) groups whatever hex codes it finds by row
 * (a family name on the left, its shades to the right, same shape as a
 * typical design-token sheet) into one draft scale per row. Each draft's
 * name and token list stay fully editable before creating, since the
 * grouping/naming is a best-effort read of the image, not guaranteed
 * correct. Kept separate from AddSetDialog since scanning is its own
 * distinct entry point, not a detail of manual entry.
 */
function ScanImageDialog({ trigger }: { trigger: ReactNode }) {
  const createSet = useAnalyseStore((s) => s.createSet);
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<ScannedGroupDraft[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setGroups([]);
      setScanMessage(null);
      setIsScanning(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (groups.length === 0 || groups.some((g) => !g.name.trim())) return;
    for (const group of groups) {
      createSet(group.name.trim(), parseTokensText(group.tokensText));
    }
    handleOpenChange(false);
  }

  async function scanImage(source: File | Blob) {
    setIsScanning(true);
    setScanMessage(null);
    try {
      const found = await scanImageForColorScales(source);
      if (found.length === 0) {
        setScanMessage("Couldn't find any hex codes in that image - try a clearer or more zoomed-in shot.");
        return;
      }
      setGroups((prev) => [
        ...prev,
        ...found.map((g, i) => ({ id: `${Date.now()}_${i}`, name: g.name, tokensText: formatTokensText(g.tokens) })),
      ]);
      const totalHex = found.reduce((sum, g) => sum + g.tokens.length, 0);
      setScanMessage(
        `Found ${totalHex} hex code${totalHex === 1 ? '' : 's'} across ${found.length} scale${found.length === 1 ? '' : 's'} - review below before creating.`
      );
    } catch {
      setScanMessage("Couldn't scan that image. Try again, or enter the tokens manually.");
    } finally {
      setIsScanning(false);
    }
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) scanImage(file);
  }

  function handlePaste(e: React.ClipboardEvent) {
    const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    e.preventDefault();
    scanImage(file);
  }

  function updateGroup(id: string, patch: Partial<Pick<ScannedGroupDraft, 'name' | 'tokensText'>>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function removeGroup(id: string) {
    setGroups((prev) => prev.filter((g) => g.id !== id));
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Scan image for tokens</DialogTitle>
          <DialogDescription>
            Upload or paste a reference-chart image - we'll read any printed hex codes and shade labels off it and group them into a
            color scale per row (client-side, no upload to a server). Each token below is "name: hex" on its own line - edit freely.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
            onPaste={handlePaste}
            className="cursor-pointer rounded-lg border border-dashed border-border-strong px-4 py-6 text-center transition hover:border-accent focus-visible:border-accent focus-visible:outline-none"
          >
            <p className="text-sm font-medium text-ink">{isScanning ? 'Scanning…' : 'Click to upload, or paste an image'}</p>
            <p className="mt-1 text-2xs text-ink-faint">⌘/Ctrl+V to paste - works anywhere in this box - scan another image to add more scales</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelected}
              className="hidden"
              aria-label="Upload image to scan for hex codes"
            />
          </div>

          {scanMessage && <p className="text-2xs text-ink-faint">{scanMessage}</p>}

          {groups.length > 0 && (
            <div className="flex flex-col gap-2">
              {groups.map((group) => (
                <div key={group.id} className="flex flex-col gap-1.5 rounded-lg border border-border px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={group.name}
                      onChange={(e) => updateGroup(group.id, { name: e.target.value })}
                      placeholder="Scale name"
                      aria-label="Scale name"
                      required
                      className="h-7 flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeGroup(group.id)}
                      aria-label={`Remove ${group.name || 'this scale'}`}
                      className="flex-shrink-0 text-ink-faint transition hover:text-warn"
                    >
                      ×
                    </button>
                  </div>
                  <textarea
                    value={group.tokensText}
                    onChange={(e) => updateGroup(group.id, { tokensText: e.target.value })}
                    aria-label={`Tokens for ${group.name || 'this scale'}`}
                    rows={Math.min(Math.max(group.tokensText.split('\n').length, 2), 8)}
                    className="w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-2xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={groups.length === 0}>
              Create {groups.length > 1 ? `${groups.length} color scales` : 'color scale'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Standalone modal for building color scales from an uploaded JSON file
 * instead of typing them in - same review-before-creating shape as
 * ScanImageDialog above (parse -> one editable draft scale per group found
 * -> "Create" applies them all as one undo step), just fed by
 * lib/color/paletteImport.ts's JSON parsing instead of OCR. A genuine Figma
 * variables export (REST API shape, a flat community-plugin export, or
 * Sorti's own Figma Variables export - see lib/color/figmaVariablesImport.ts)
 * resolves RGBA values to hex and skips alias variables without attempting
 * to follow the reference chain, surfacing how many were skipped/invalid
 * alongside the usual "found N colors" summary. Anything else falls back to
 * a generic nested-object walk for most other "design tokens" JSON files.
 */
function ImportJsonDialog({ trigger }: { trigger: ReactNode }) {
  const createSet = useAnalyseStore((s) => s.createSet);
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<ScannedGroupDraft[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setGroups([]);
      setMessage(null);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (groups.length === 0 || groups.some((g) => !g.name.trim())) return;
    for (const group of groups) {
      createSet(group.name.trim(), parseTokensText(group.tokensText));
    }
    handleOpenChange(false);
  }

  async function importFile(file: File) {
    setMessage(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setMessage(`Couldn't parse "${file.name}" as JSON - check it's valid JSON and try again.`);
      return;
    }

    const { groups: allGroups, figmaSummary } = parseImportedPalette(parsed);
    const found = allGroups.filter((g) => g.tokens.length > 0);
    const totalTokens = found.reduce((sum, g) => sum + g.tokens.length, 0);
    const skippedCount = figmaSummary?.skippedAliases.length ?? 0;
    const invalidCount = figmaSummary?.invalid.length ?? 0;

    if (totalTokens === 0) {
      setMessage(
        skippedCount > 0 || invalidCount > 0
          ? `No literal colors found - ${skippedCount} alias${skippedCount === 1 ? '' : 'es'} and ${invalidCount} invalid value${invalidCount === 1 ? '' : 's'} skipped.`
          : "Couldn't find any colors in that file."
      );
      return;
    }

    setGroups((prev) => [
      ...prev,
      ...found.map((g, i) => ({
        id: `${Date.now()}_${i}`,
        name: g.name,
        tokensText: formatTokensText(g.tokens.map((t) => ({ name: t.name ?? '', hex: t.hex }))),
      })),
    ]);

    const parts = [`Found ${totalTokens} color${totalTokens === 1 ? '' : 's'} across ${found.length} scale${found.length === 1 ? '' : 's'}`];
    if (skippedCount > 0) parts.push(`${skippedCount} alias${skippedCount === 1 ? '' : 'es'} skipped`);
    if (invalidCount > 0) parts.push(`${invalidCount} invalid`);
    setMessage(`${parts.join(', ')} - review below before creating.`);
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) importFile(file);
  }

  function updateGroup(id: string, patch: Partial<Pick<ScannedGroupDraft, 'name' | 'tokensText'>>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function removeGroup(id: string) {
    setGroups((prev) => prev.filter((g) => g.id !== id));
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import JSON</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
            className="cursor-pointer rounded-lg border border-dashed border-border-strong px-4 py-6 text-center transition hover:border-accent focus-visible:border-accent focus-visible:outline-none"
          >
            <p className="text-sm font-medium text-ink">Click to upload a .json file</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelected}
              className="hidden"
              aria-label="Upload JSON file of colors"
            />
          </div>

          {message && <p className="text-2xs text-ink-faint">{message}</p>}

          {groups.length > 0 && (
            <div className="flex flex-col gap-2">
              {groups.map((group) => (
                <div key={group.id} className="flex flex-col gap-1.5 rounded-lg border border-border px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={group.name}
                      onChange={(e) => updateGroup(group.id, { name: e.target.value })}
                      placeholder="Scale name"
                      aria-label="Scale name"
                      required
                      className="h-7 flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeGroup(group.id)}
                      aria-label={`Remove ${group.name || 'this scale'}`}
                      className="flex-shrink-0 text-ink-faint transition hover:text-warn"
                    >
                      ×
                    </button>
                  </div>
                  <textarea
                    value={group.tokensText}
                    onChange={(e) => updateGroup(group.id, { tokensText: e.target.value })}
                    aria-label={`Tokens for ${group.name || 'this scale'}`}
                    rows={Math.min(Math.max(group.tokensText.split('\n').length, 2), 8)}
                    className="w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-2xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={groups.length === 0}>
              Create {groups.length > 1 ? `${groups.length} color scales` : 'color scale'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One swatch, styled to match Create > Palette's own step cells
 * (LightnessContrastSteps.tsx's `Cell`: a ~71px colored block). A name is
 * optional; a hex is the only thing actually required. Before a valid hex
 * is entered the cell is an empty dashed slot with just the two inputs -
 * once one lands, it fills in with the color and shows the computed
 * lightness alongside the hex, mirroring how Create's own cells show a
 * lightness label + hex together.
 */
function SwatchCell({ setId, swatch, autoFocusHex }: { setId: string; swatch: AnalyseSwatch; autoFocusHex: boolean }) {
  const renameSwatch = useAnalyseStore((s) => s.renameSwatch);
  const updateSwatchHex = useAnalyseStore((s) => s.updateSwatchHex);
  const removeSwatch = useAnalyseStore((s) => s.removeSwatch);
  const suppressDuplicateWarning = useAnalyseStore((s) => s.suppressDuplicateWarning);
  const setSuppressDuplicateWarning = useAnalyseStore((s) => s.setSuppressDuplicateWarning);

  const [hexDraft, setHexDraft] = useState(swatch.hex);
  const [error, setError] = useState<string | null>(null);
  // Holds the raw input awaiting confirmation while the duplicate dialog is open (null = closed).
  const [pendingDuplicateHex, setPendingDuplicateHex] = useState<string | null>(null);
  // Distinguishes "closed via Use anyway" (keep the typed draft) from Cancel/Escape/overlay
  // click (revert the draft) - onOpenChange fires for all of these the same way.
  const confirmedDuplicateRef = useRef(false);

  const hasHex = swatch.hex !== '';
  const textColor = hasHex ? readableTextColor(swatch.hex) : undefined;

  // Non-blocking: just flags a hex already used elsewhere so the user can catch
  // an accidental repeat, but duplicates are still valid input (e.g. intentional reuse).
  const isDuplicate = useAnalyseStore((s) =>
    hasHex
      ? s.sets.some((set) => set.swatches.some((sw) => sw.id !== swatch.id && sw.hex === swatch.hex))
      : false
  );

  function findsDuplicate(normalizedHex: string) {
    return useAnalyseStore
      .getState()
      .sets.some((set) => set.swatches.some((sw) => sw.id !== swatch.id && sw.hex === normalizedHex));
  }

  function actuallyCommit(rawInput: string) {
    const result = updateSwatchHex(setId, swatch.id, rawInput);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
  }

  function commitHex(rawInput: string) {
    if (rawInput === swatch.hex) return;
    if (!suppressDuplicateWarning) {
      const normalized = normalizeToHex(rawInput.trim());
      if (normalized && findsDuplicate(normalized)) {
        setPendingDuplicateHex(rawInput);
        return;
      }
    }
    actuallyCommit(rawInput);
  }

  return (
    <div
      className={`group relative flex w-[71px] min-h-16 flex-shrink-0 flex-col justify-center gap-0.5 px-2.5 py-2 ${
        hasHex ? '' : 'border border-dashed border-border-strong'
      }`}
      style={hasHex ? { backgroundColor: swatch.hex, color: textColor } : undefined}
    >
      {error ? (
        <ErrorDot message={error} />
      ) : (
        isDuplicate && <ErrorDot message="This hex value is already used elsewhere in your color scales." />
      )}
      <AlertDialog
        open={pendingDuplicateHex !== null}
        onOpenChange={(open) => {
          if (!open) {
            if (!confirmedDuplicateRef.current) setHexDraft(swatch.hex);
            confirmedDuplicateRef.current = false;
            setPendingDuplicateHex(null);
          }
        }}
      >
        {/*
          When this opens via an Enter keypress in the hex input (not just blur),
          Radix's default auto-focus moves focus onto a button inside (e.g. Cancel)
          while that same Enter key event is still in flight - the browser then
          treats it as an Enter-activation of the now-focused button, instantly
          closing the dialog we just opened. Keeping focus on the content
          container itself (not a button) instead of the default target sidesteps
          the race entirely.
        */}
        <AlertDialogContent onOpenAutoFocus={(e) => e.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle>This hex already exists</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDuplicateHex} is already used by another token. You can still use it if that's intentional.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <LabeledSwitch
            id={`suppress-duplicate-${swatch.id}`}
            checked={suppressDuplicateWarning}
            onCheckedChange={setSuppressDuplicateWarning}
            label="Don't ask me again"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-primary text-primary-foreground hover:bg-primary/80"
              onClick={() => {
                confirmedDuplicateRef.current = true;
                if (pendingDuplicateHex !== null) actuallyCommit(pendingDuplicateHex);
              }}
            >
              Use anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ConfirmDeleteDialog
        trigger={
          <button
            type="button"
            aria-label="Remove token"
            className={`absolute right-1 top-1 rounded-full px-1 text-2xs leading-none opacity-0 transition group-hover:opacity-100 ${
              hasHex ? 'bg-black/30 hover:bg-black/50' : 'text-ink-faint hover:text-warn'
            }`}
            style={hasHex ? { color: textColor } : undefined}
          >
            ×
          </button>
        }
        title={`Delete ${swatch.name || 'this token'}?`}
        description="This can't be undone."
        onConfirm={() => removeSwatch(setId, swatch.id)}
      />
      <input
        value={swatch.name}
        onChange={(e) => renameSwatch(setId, swatch.id, e.target.value)}
        placeholder="Name"
        aria-label="Token name (optional)"
        style={textColor ? { color: textColor } : undefined}
        className={`w-full truncate bg-transparent text-2xs outline-none placeholder:opacity-60 ${
          hasHex ? '' : 'text-ink-faint'
        }`}
      />
      <input
        value={hexDraft}
        onChange={(e) => {
          setHexDraft(e.target.value);
          if (error) setError(null);
        }}
        onBlur={() => commitHex(hexDraft)}
        onKeyDown={(e) => e.key === 'Enter' && commitHex(hexDraft)}
        placeholder="#7A45FF"
        autoFocus={autoFocusHex}
        aria-label="Token hex value"
        style={textColor ? { color: textColor } : undefined}
        className={`w-full truncate bg-transparent font-mono text-xs font-semibold outline-none placeholder:opacity-60 ${
          hasHex ? '' : 'text-ink-faint'
        }`}
      />
      {hasHex && (
        <div className="font-mono text-2xs opacity-80">L {labLightness(swatch.hex).toFixed(0)}</div>
      )}
    </div>
  );
}

/** The trailing "add swatch" cell, sized to match SwatchCell so it reads as part of the same strip. */
function AddSwatchCell({ setId, onAdded }: { setId: string; onAdded: (id: string) => void }) {
  const addSwatch = useAnalyseStore((s) => s.addSwatch);
  return (
    <button
      type="button"
      onClick={() => onAdded(addSwatch(setId))}
      aria-label="Add token"
      className="flex w-[71px] flex-shrink-0 items-center justify-center border border-dashed border-border-strong text-lg text-ink-faint transition hover:border-accent hover:text-accent"
    >
      +
    </button>
  );
}

function SetRow({
  setId,
  name,
  swatches,
  isFirst,
  reorderable,
  isDragged,
  isDragOver,
  onDragStartRow,
  onDragEndRow,
  onDragOverRow,
  onDragLeaveRow,
  onDropRow,
}: {
  setId: string;
  name: string;
  swatches: AnalyseSwatch[];
  isFirst: boolean;
  reorderable: boolean;
  isDragged: boolean;
  isDragOver: boolean;
  onDragStartRow: () => void;
  onDragEndRow: () => void;
  onDragOverRow: () => void;
  onDragLeaveRow: () => void;
  onDropRow: () => void;
}) {
  const renameSet = useAnalyseStore((s) => s.renameSet);
  const removeSet = useAnalyseStore((s) => s.removeSet);
  const [lastAddedSwatchId, setLastAddedSwatchId] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);

  return (
    <div
      className={`group flex min-h-16 transition-opacity ${isFirst ? '' : 'border-t border-border'} ${
        isDragged ? 'opacity-40' : ''
      } ${isDragOver ? 'ring-2 ring-inset ring-accent' : ''}`}
      onDragOver={(e) => {
        if (!reorderable) return;
        e.preventDefault();
        onDragOverRow();
      }}
      onDragLeave={onDragLeaveRow}
      onDrop={(e) => {
        if (!reorderable) return;
        e.preventDefault();
        onDropRow();
      }}
    >
      <div className="sticky left-0 z-10 flex w-32 flex-shrink-0 items-center gap-1 bg-surface pl-1 pr-3 py-2">
        {reorderable && (
          <div
            draggable
            onDragStart={(e) => {
              onDragStartRow();
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={onDragEndRow}
            aria-label={`Reorder ${name || 'color scale'}`}
            className="flex flex-shrink-0 cursor-grab items-center text-ink-faint opacity-0 transition active:cursor-grabbing group-hover:opacity-70"
          >
            <GripVertical className="size-3.5" />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <div className="flex items-center gap-1">
          {isEditingName ? (
            <Input
              value={name}
              onChange={(e) => renameSet(setId, e.target.value)}
              placeholder="e.g. Primary"
              autoFocus
              onBlur={() => setIsEditingName(false)}
              onKeyDown={(e) => e.key === 'Enter' && setIsEditingName(false)}
              className="h-7 flex-1 text-xs"
            />
          ) : (
            <div className="flex flex-1 items-center justify-between gap-1">
              <span className="truncate text-xs font-semibold text-ink">{name || 'Untitled'}</span>
              <button
                type="button"
                onClick={() => setIsEditingName(true)}
                aria-label={`Edit ${name || 'color scale'} name`}
                className="flex-shrink-0 text-ink-faint transition hover:text-accent"
              >
                <Pencil className="size-3" />
              </button>
            </div>
          )}
          {/*
            Rendered unconditionally (not inside the isEditingName branch
            above) so the AlertDialog it owns stays mounted across a
            blur-triggered edit-mode exit - blur fires (and this button
            hides via CSS) before the click that opened it would otherwise
            finish, and since AlertDialogContent portals into <body>,
            unmounting this component would silently close the dialog out
            from under the user. Only visibility toggles with edit mode.
          */}
          <ConfirmDeleteDialog
            trigger={
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                aria-label={`Remove ${name || 'color scale'}`}
                className={`flex-shrink-0 text-ink-faint transition hover:text-warn ${isEditingName ? '' : 'hidden'}`}
              >
                ×
              </button>
            }
            title={`Delete "${name || 'this color scale'}"?`}
            description={`This removes the color scale and ${swatches.length === 0 ? 'has no tokens in it yet' : `all ${swatches.length} token${swatches.length === 1 ? '' : 's'} inside it`}. This can't be undone.`}
            onConfirm={() => removeSet(setId)}
          />
        </div>
        <span className="font-mono text-2xs text-ink-muted">
          {swatches.length} token{swatches.length === 1 ? '' : 's'}
        </span>
        </div>
      </div>
      <div className="flex">
        {swatches.map((sw) => (
          <SwatchCell key={sw.id} setId={setId} swatch={sw} autoFocusHex={sw.id === lastAddedSwatchId} />
        ))}
        <AddSwatchCell setId={setId} onAdded={setLastAddedSwatchId} />
      </div>
    </div>
  );
}

/**
 * Analyse mode's Palette tab: a manual data-entry table for colors the user
 * already has elsewhere - named sets (rows) of hex swatches, no analysis
 * output yet (that's a later step; see useAnalyseStore.ts for the data).
 * Styled to match Create > Palette's own table (LightnessContrastSteps.tsx:
 * sticky left label column + a strip of colored cells) since it's the same
 * "rows of colors" shape, just editable instead of generated.
 */
export function AnalysePaletteTable() {
  const sets = useAnalyseStore((s) => s.sets);
  const moveSet = useAnalyseStore((s) => s.moveSet);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  if (sets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border px-6 py-10 text-center">
        <p className="text-sm text-ink-faint">No color scales yet — add one to start entering colors.</p>
        <div className="flex items-center gap-2">
          <AddSetDialog trigger={<Button variant="outline" size="sm">Add color scale</Button>} />
          <ScanImageDialog trigger={<Button variant="outline" size="sm">Scan image</Button>} />
          <ImportJsonDialog trigger={<Button variant="outline" size="sm">Import JSON</Button>} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="overflow-x-auto rounded-md border border-border">
        {sets.map((s, i) => (
          <SetRow
            key={s.id}
            setId={s.id}
            name={s.name}
            swatches={s.swatches}
            isFirst={i === 0}
            reorderable={sets.length > 1}
            isDragged={draggedId === s.id}
            isDragOver={dragOverId === s.id && draggedId !== s.id}
            onDragStartRow={() => setDraggedId(s.id)}
            onDragEndRow={() => {
              setDraggedId(null);
              setDragOverId(null);
            }}
            onDragOverRow={() => setDragOverId(s.id)}
            onDragLeaveRow={() => setDragOverId((id) => (id === s.id ? null : id))}
            onDropRow={() => {
              if (draggedId && draggedId !== s.id) moveSet(draggedId, s.id);
              setDraggedId(null);
              setDragOverId(null);
            }}
          />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <AddSetDialog trigger={<Button variant="outline" size="sm">Add color scale</Button>} />
        <ScanImageDialog trigger={<Button variant="outline" size="sm">Scan image</Button>} />
        <ImportJsonDialog trigger={<Button variant="outline" size="sm">Import JSON</Button>} />
      </div>
    </div>
  );
}

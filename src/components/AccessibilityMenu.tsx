import { Glasses } from 'lucide-react';
import { useProjectStore } from '@/store/useProjectStore';
import type { ColorBlindnessMode } from '@/types/color';
import { COLOR_BLINDNESS_LABELS, COLOR_BLINDNESS_MODES } from '@/lib/colorBlindness';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function AccessibilityMenu() {
  const colorBlindnessMode = useProjectStore((s) => s.project.colorBlindnessMode);
  const setColorBlindnessMode = useProjectStore((s) => s.setColorBlindnessMode);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Accessibility"
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-border-strong text-ink-muted transition hover:border-accent hover:text-accent"
        >
          <Glasses className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56">
        <div className="flex flex-col gap-2">
          <Label htmlFor="color-blindness" className="text-2xs uppercase tracking-wide text-ink-faint">
            Color blindness
          </Label>
          <Select
            value={colorBlindnessMode}
            onValueChange={(v) => setColorBlindnessMode(v as ColorBlindnessMode)}
          >
            <SelectTrigger id="color-blindness" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COLOR_BLINDNESS_MODES.map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {COLOR_BLINDNESS_LABELS[mode]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </PopoverContent>
    </Popover>
  );
}

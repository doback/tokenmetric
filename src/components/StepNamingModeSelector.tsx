import type { StepNamingMode } from '@/types/color';
import { useProjectStore } from '@/store/useProjectStore';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const NAMING_LABELS: Record<StepNamingMode, string> = {
  index: 'Index scale',
  value: 'Value scale',
};

/** Inline "Naming method" label + dropdown, for the Palette tab's header row. */
export function StepNamingModeSelector() {
  const stepNamingMode = useProjectStore((s) => s.project.stepNamingMode);
  const setStepNamingMode = useProjectStore((s) => s.setStepNamingMode);

  return (
    <div className="flex flex-shrink-0 items-center gap-2">
      <Label htmlFor="step-naming-mode" className="whitespace-nowrap text-2xs uppercase tracking-wide text-ink-faint">
        Naming method
      </Label>
      <Select value={stepNamingMode} onValueChange={(v) => setStepNamingMode(v as StepNamingMode)}>
        <SelectTrigger id="step-naming-mode" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(NAMING_LABELS) as StepNamingMode[]).map((mode) => (
            <SelectItem key={mode} value={mode}>
              {NAMING_LABELS[mode]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

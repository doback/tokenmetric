import type { AnalysisSpace } from '@/types/color';
import { useProjectStore } from '@/store/useProjectStore';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const SPACE_LABELS: Record<AnalysisSpace, string> = {
  cam02ucs: 'CAM02-UCS',
  oklab: 'OKLab',
  lab: 'CIE Lab',
  lch: 'CIE LCh',
  hsl: 'HSL',
};

interface Props {
  /** Inline trigger only, no label/full-width stack - for embedding next to a section heading (e.g. the 3D plot it drives). */
  compact?: boolean;
}

export function AnalysisSpaceSelector({ compact = false }: Props) {
  const analysisSpace = useProjectStore((s) => s.project.analysisSpace);
  const setAnalysisSpace = useProjectStore((s) => s.setAnalysisSpace);

  const select = (
    <Select value={analysisSpace} onValueChange={(v) => setAnalysisSpace(v as AnalysisSpace)}>
      <SelectTrigger id="analysis-space" aria-label="Analysis color space" className={compact ? 'w-40' : 'w-full'}>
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
  );

  if (compact) return select;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="analysis-space" className="text-2xs uppercase tracking-wide text-ink-faint">
        Analysis color space
      </Label>
      {select}
    </div>
  );
}

export { SPACE_LABELS };

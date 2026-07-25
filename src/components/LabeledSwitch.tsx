import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

interface Props {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
}

export function LabeledSwitch({ id, checked, onCheckedChange, label }: Props) {
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} size="sm" />
      <Label htmlFor={id} className="cursor-pointer text-2xs font-medium text-ink">
        {label}
      </Label>
    </div>
  );
}

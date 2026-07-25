import { HexColorPicker } from 'react-colorful';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

interface ColorPickerProps {
  /** Current hex value, e.g. "#7dd3c0". Doesn't need to be valid - falls back visually. */
  value: string;
  onChange: (hex: string) => void;
  className?: string;
}

/**
 * shadcn doesn't ship an official color-picker component, so this composes
 * the shadcn Popover primitive with react-colorful's saturation/hue canvas -
 * the standard pairing the shadcn ecosystem uses for this.
 */
function ColorPicker({ value, onChange, className }: ColorPickerProps) {
  const swatchColor = HEX_PATTERN.test(value) ? value : '#000000';

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Pick a color"
          data-slot="color-picker-trigger"
          className={cn(
            'h-8 w-8 flex-shrink-0 rounded-md border border-input',
            className
          )}
          style={{ backgroundColor: swatchColor }}
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3">
        <HexColorPicker color={swatchColor} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}

export { ColorPicker };

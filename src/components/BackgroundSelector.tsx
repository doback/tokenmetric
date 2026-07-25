import { useState } from 'react';
import { useProjectStore } from '@/store/useProjectStore';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ColorPicker } from '@/components/ui/color-picker';

export function BackgroundSelector() {
  const background = useProjectStore((s) => s.project.background);
  const setBackground = useProjectStore((s) => s.setBackground);
  const [draft, setDraft] = useState(background);
  const [error, setError] = useState<string | null>(null);

  function commit(rawInput: string) {
    const result = setBackground(rawInput);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="background-color" className="text-2xs uppercase tracking-wide text-ink-faint">
        Contrast background
      </Label>
      <div className="flex items-center gap-2">
        <ColorPicker
          value={draft}
          onChange={(hex) => {
            setDraft(hex);
            commit(hex);
          }}
        />
        <Input
          id="background-color"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => e.key === 'Enter' && commit(draft)}
          className="flex-1 font-mono"
        />
      </div>
      {error && <p className="text-2xs text-destructive">{error}</p>}
    </div>
  );
}

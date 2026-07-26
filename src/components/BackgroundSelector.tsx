import { useEffect, useState } from 'react';
import { useProjectStore } from '@/store/useProjectStore';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ColorPicker } from '@/components/ui/color-picker';
import { cn } from '@/lib/utils';

const DEFAULT_DARK_BACKGROUND = '#000000';

/**
 * One background at a time drives contrast math app-wide (AppShell reads
 * `activeBackground(project)`) - light mode is always present, dark mode is
 * optional and only becomes selectable once the user adds a color for it.
 */
export function BackgroundSelector() {
  const background = useProjectStore((s) => s.project.background);
  const darkBackground = useProjectStore((s) => s.project.darkBackground);
  const backgroundMode = useProjectStore((s) => s.project.backgroundMode);
  const setBackground = useProjectStore((s) => s.setBackground);
  const setDarkBackground = useProjectStore((s) => s.setDarkBackground);
  const setBackgroundMode = useProjectStore((s) => s.setBackgroundMode);

  const activeValue = backgroundMode === 'dark' && darkBackground ? darkBackground : background;
  const [draft, setDraft] = useState(activeValue);
  const [error, setError] = useState<string | null>(null);

  // Each mode keeps its own committed color - reset the draft input whenever
  // the active mode (or its underlying value) changes out from under it.
  useEffect(() => {
    setDraft(activeValue);
    setError(null);
  }, [activeValue]);

  function commit(rawInput: string) {
    const result = backgroundMode === 'dark' ? setDarkBackground(rawInput) : setBackground(rawInput);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <Label className="text-2xs uppercase tracking-wide text-ink-faint">Contrast background</Label>

      <div className="flex rounded-md border border-border-strong p-0.5">
        <button
          type="button"
          onClick={() => setBackgroundMode('light')}
          className={cn(
            'flex-1 rounded-sm px-2 py-1 text-2xs font-medium transition',
            backgroundMode === 'light' ? 'bg-surface-raised text-ink' : 'text-ink-faint hover:text-ink'
          )}
        >
          Light mode
        </button>
        <button
          type="button"
          onClick={() => {
            if (!darkBackground) setDarkBackground(DEFAULT_DARK_BACKGROUND);
            setBackgroundMode('dark');
          }}
          className={cn(
            'flex-1 rounded-sm px-2 py-1 text-2xs font-medium transition',
            backgroundMode === 'dark' ? 'bg-surface-raised text-ink' : 'text-ink-faint hover:text-ink'
          )}
        >
          {darkBackground ? 'Dark mode' : '+ Dark mode'}
        </button>
      </div>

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

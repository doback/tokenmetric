/**
 * Temporary build-time reference marker - drops a number in a component's
 * top-left corner so it can be pointed at by number in conversation. Remove
 * once the layout settles; not meant to ship.
 */
export function DevNumberBadge({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="absolute -left-2 -top-2 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-border-strong bg-surface-raised font-mono text-2xs font-bold text-ink shadow"
    >
      {n}
    </span>
  );
}

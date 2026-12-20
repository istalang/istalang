/**
 * Pulsing lines standing in for content not loaded yet (kit: a component's own loading state): a
 * collection's records, a card's body, a table's cells. One look, so everything loading pulses alike.
 */

/** How many lines (a block's) or rows (a table's) stand in for what is not loaded yet, as keys. */
export const LOADING_STAND_INS = ['first', 'second', 'third'] as const;

/** One pulsing line, as wide as what it stands in for. */
export function LoadingLine({ className = '' }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block h-4 rounded-sm bg-surface-container motion-safe:animate-pulse ${className}`}
    />
  );
}

/** A block of lines, the last one shorter, as a paragraph ends. */
export function LoadingLines() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      {LOADING_STAND_INS.map((line) => (
        <LoadingLine className={line === 'third' ? 'w-2/3' : ''} key={line} />
      ))}
    </div>
  );
}

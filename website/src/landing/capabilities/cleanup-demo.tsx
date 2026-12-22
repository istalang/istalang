/** What `approve` holds while it waits, and what becomes of each as it returns. */

/** In the order they go: the last made first. */
const holdings = [
  { kind: 'timer', name: 'time.delay(5d)', end: 'cancelled' },
  { kind: 'call', name: 'remindDaily(id)', end: 'stopped' },
  { kind: 'message', name: 'to finance, unread', end: 'taken back' },
  { kind: 'message', name: 'to legal, unread', end: 'taken back' },
  { kind: 'onExit', name: 'log("approval closed")', end: 'ran' },
] as const;

const staggered = 0.12;

interface CleanupDemoProps {
  readonly isReturned: boolean;
  readonly onChange: (isReturned: boolean) => void;
}

export function CleanupDemo({ isReturned, onChange }: CleanupDemoProps) {
  return (
    <div class="panel demo">
      <div class="demo-head">
        <p class="small-label">what approve holds</p>
        <button type="button" class="small-button strong" onClick={() => onChange(!isReturned)}>
          {isReturned ? '↺ start again' : 'an answer arrives'}
        </button>
      </div>
      <ul class="holdings" data-returned={isReturned}>
        {holdings.map(({ kind, name, end }, index) => (
          <li key={name} style={{ '--delay': `${isReturned ? index * staggered : 0}s` }}>
            <span class="holding-kind">{kind}</span>
            <span class="holding-name">{name}</span>
            <span class="holding-end">{isReturned ? end : 'held'}</span>
          </li>
        ))}
      </ul>
      <p class="demo-result" aria-live="polite">
        {isReturned ? 'returned: nothing is left behind' : 'waiting for an answer'}
      </p>
    </div>
  );
}

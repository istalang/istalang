/** The `select` of `outcome`, raced: one case wins, and the others are let go of. */

import { useEffect, useState } from 'preact/hooks';
import { prefersStillness } from '../motion/use-timeline.ts';

const lanes = [
  { waits: 'verdictOn(req.id)', outcome: '"answered by cfo"' },
  { waits: 'cancelled(req.id)', outcome: '"cancelled: changed my mind"' },
  { waits: 'deadline', outcome: '"expired"' },
] as const;

const frame = 50;
const step = 0.018;
const deadlineLength = 1;

/** How long each case takes to be ready, by chance; the deadline is what it is. */
const drawn = () => [0.45 + Math.random() * 0.7, 0.6 + Math.random() * 0.7, deadlineLength];

/** A race the first case has won, which the server draws and a still page shows. */
const finished = { lengths: [0.7, 1.2, deadlineLength], at: 0.7 };

export function RaceDemo() {
  const [{ lengths, at }, setRace] = useState(finished);
  const end = Math.min(...lengths);
  const isRunning = at < end;
  const winner = isRunning ? undefined : lengths.indexOf(end);

  useEffect(() => {
    if (!prefersStillness()) {
      setRace({ lengths: drawn(), at: 0 });
    }
  }, []);

  useEffect(() => {
    if (!isRunning) {
      return;
    }
    const timer = setInterval(
      () => setRace((race) => ({ ...race, at: Math.min(end, race.at + step) })),
      frame,
    );
    return () => clearInterval(timer);
  }, [isRunning, end]);

  const status = (index: number) => {
    if (winner === undefined) {
      return 'waiting';
    }
    return index === winner ? 'won' : 'let go of';
  };
  return (
    <div class="panel demo">
      <div class="demo-head">
        <p class="small-label">the first one ready wins</p>
        <button
          type="button"
          class="small-button strong"
          onClick={() => setRace({ lengths: drawn(), at: 0 })}
        >
          ↻ race again
        </button>
      </div>
      <ul class="lanes">
        {lanes.map(({ waits }, index) => (
          <li key={waits} data-status={status(index)}>
            <span>{waits}</span>
            <span class="lane-status">{status(index)}</span>
            <span class="track">
              <span style={{ width: `${Math.min(1, at / (lengths[index] ?? 1)) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p class="demo-result" aria-live="polite">
        returns <strong>{winner === undefined ? '…' : lanes[winner]?.outcome}</strong>
      </p>
    </div>
  );
}

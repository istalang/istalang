/** The `select` of `outcome`, raced: one case wins, and the others are let go of. */

import { useState } from 'preact/hooks';
import { useTimeline } from '../motion/use-timeline.ts';

const lanes = [
  { waits: 'verdicts.receive()', outcome: '"answered by cfo"' },
  { waits: 'cancels.receive()', outcome: '"cancelled: changed my mind"' },
  { waits: 'deadline', outcome: '"expired"' },
] as const;

/**
 * How long a race is shown for, in seconds, whoever wins it. The clock knows nothing of the cases, so
 * a race just drawn is never timed by the one before.
 */
const raceLength = 2.4;

/** How long each case takes: the deadline is what it is, and the others take what chance gives them. */
const deadlineLength = 2.8;
const drawn = () => [1.3 + Math.random() * 2, 1.7 + Math.random() * 2, deadlineLength];

/** The race the server draws: the first case wins it. */
const firstRace = [2, 3.4, deadlineLength];

export function RaceDemo() {
  const [lengths, setLengths] = useState(firstRace);
  const end = Math.min(...lengths);
  const { time, replay, ref } = useTimeline({
    length: raceLength,
    still: raceLength,
    repeats: false,
  });
  const winner = time < raceLength ? undefined : lengths.indexOf(end);
  const passed = (time / raceLength) * end;
  const raceAgain = () => {
    setLengths(drawn());
    replay();
  };

  const status = (index: number) => {
    if (winner === undefined) {
      return 'waiting';
    }
    return index === winner ? 'won' : 'let go of';
  };
  return (
    <div ref={ref} class="panel demo">
      <div class="demo-head">
        <p class="small-label">the first one ready wins</p>
        <button type="button" class="small-button strong" onClick={raceAgain}>
          ↻ race again
        </button>
      </div>
      <ul class="lanes">
        {lanes.map(({ waits }, index) => (
          <li key={waits} data-status={status(index)}>
            <span>{waits}</span>
            <span class="lane-status">{status(index)}</span>
            <span class="track">
              <span style={{ width: `${Math.min(1, passed / (lengths[index] ?? 1)) * 100}%` }} />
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

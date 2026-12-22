/** The purchase's test, run: five days pass on a fake clock between two lines. */

import { useEffect, useState } from 'preact/hooks';
import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, lineWith } from '../code/lines.ts';
import { prefersStillness } from '../motion/use-timeline.ts';

const days = 5;
const frame = 50;
const step = 0.03;

/** What the test has done by each point of its run, from 0 to 1. */
const events = [
  { by: 0.15, line: 'run.idle()', text: 'the purchase waits for a verdict' },
  { by: 0.9, line: 'clock.advance', text: 'five days pass, and the deadline is reached' },
  { by: 1, line: 'assertEq', text: 'it returned "expired"' },
] as const;

export function TestRun({ lines }: { readonly lines: Lines }) {
  const [at, setAt] = useState(1);
  const isDone = at >= 1;
  useEffect(() => {
    if (isDone) {
      return;
    }
    const timer = setInterval(() => setAt((now) => Math.min(1, now + step)), frame);
    return () => clearInterval(timer);
  }, [isDone]);
  const current = isDone ? undefined : events.find(({ by }) => at < by);
  return (
    <div class="columns">
      <div class="panel">
        <div class="panel-bar">
          <span>purchase.test.ista</span>
        </div>
        <CodeLines
          lines={lines}
          marked={current === undefined ? undefined : lineWith(lines, current.line)}
        />
      </div>
      <div class="panel demo">
        <div class="demo-head">
          <p class="small-label">the test’s own clock</p>
          <button
            type="button"
            class="small-button strong"
            onClick={() => setAt(prefersStillness() ? 1 : 0)}
          >
            ▶ ista test
          </button>
        </div>
        <p class="clock" data-tone="ice">
          day {(at * days).toFixed(1)}
        </p>
        <span class="track">
          <span style={{ width: `${at * 100}%` }} />
        </span>
        <ol class="checks">
          {events.map(({ by, text }) => (
            <li key={text} data-done={at >= by}>
              {text}
            </li>
          ))}
        </ol>
        <p class="demo-result" aria-live="polite">
          {isDone ? '✓ 1 passed, 0 failed, 0 skipped.' : 'running…'}
        </p>
      </div>
    </div>
  );
}

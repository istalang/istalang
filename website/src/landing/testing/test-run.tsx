/** The purchase's test, run: five days pass on a fake clock between two lines. */

import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn } from '../code/lines.ts';
import { useTimeline } from '../motion/use-timeline.ts';

const days = 5;
/** In seconds of the page's time. */
const runLength = 1.7;

/** What the test has done by each point of its run, from 0 to 1. */
const events = [
  { by: 0.15, line: 'run.idle()', text: 'the purchase waits for a verdict' },
  { by: 0.9, line: 'clock.advance', text: 'five days pass, and the deadline is reached' },
  { by: 1, line: 'assertEq', text: 'it returned "expired"' },
] as const;

export function TestRun({ lines }: { readonly lines: Lines }) {
  const marks = marksIn(
    lines,
    events.map(({ line }) => line),
  );
  const { time, replay, ref } = useTimeline({
    length: runLength,
    still: runLength,
    repeats: false,
    starts: false,
  });
  const at = time / runLength;
  const isDone = at >= 1;
  const current = events.find(({ by }) => at < by);
  return (
    <div ref={ref} class="columns">
      <div class="panel">
        <div class="panel-bar">
          <span>purchase.test.ista</span>
        </div>
        <CodeLines lines={lines} marked={marks.get(current?.line ?? '')} />
      </div>
      <div class="panel demo">
        <div class="demo-head">
          <p class="small-label">the test’s own clock</p>
          <button type="button" class="small-button strong" onClick={replay}>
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

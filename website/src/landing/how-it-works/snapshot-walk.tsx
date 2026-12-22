/**
 * One run of `approve`, step by step: it runs, is saved, stops existing anywhere but in its
 * snapshot, and carries on days later on another machine.
 */

import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn, type Tone } from '../code/lines.ts';
import { day, hour, weekTime } from '../motion/calendar.ts';
import { PauseButton } from '../motion/pause-button.tsx';
import { progress, useTimeline } from '../motion/use-timeline.ts';

type Mode = 'running' | 'saved' | 'waiting' | 'done';

interface Step {
  readonly mode: Mode;
  /** Words of the line it stands at. */
  readonly line: string;
  readonly machine?: string;
  /** What happened as it began. */
  readonly event: string;
  readonly from: number;
  readonly until?: number;
  readonly snapshot: Readonly<Record<string, string>>;
}

const start = 9 * hour;
const answered = 2 * day + 14 * hour;
const paid = answered + day;

const req = '{ id: "PR-0193", amount: 48_000 }';
const reply = '{ ok: true, by: "cfo" }';

const steps: readonly Step[] = [
  {
    mode: 'running',
    line: 'notify(',
    machine: 'machine A',
    event: 'started on machine A',
    from: start,
    snapshot: { req },
  },
  {
    mode: 'saved',
    line: 'await replyTo',
    machine: 'machine A',
    event: 'saved at the first await',
    from: start,
    snapshot: { req, 'waits for': 'a reply' },
  },
  {
    mode: 'waiting',
    line: 'await replyTo',
    event: 'machine A restarts, and nothing is lost',
    from: start,
    until: answered,
    snapshot: { req, 'waits for': 'a reply' },
  },
  {
    mode: 'running',
    line: 'if not reply.ok',
    machine: 'machine C',
    event: 'the reply came: carries on, on machine C',
    from: answered,
    snapshot: { req, reply },
  },
  {
    mode: 'saved',
    line: 'time.delay(1d)',
    machine: 'machine C',
    event: 'saved at the second await',
    from: answered,
    snapshot: { req, reply, 'waits for': 'one day' },
  },
  {
    mode: 'waiting',
    line: 'time.delay(1d)',
    event: 'a day passes, with nothing running',
    from: answered,
    until: paid,
    snapshot: { req, reply, 'waits for': 'one day' },
  },
  {
    mode: 'running',
    line: 'pay(',
    machine: 'machine B',
    event: 'carries on, on machine B, and pays',
    from: paid,
    snapshot: { req, reply },
  },
  {
    mode: 'done',
    line: '"paid"',
    machine: 'machine B',
    event: 'returned "paid"',
    from: paid,
    snapshot: { result: '"paid"' },
  },
];

const modeNames: Readonly<Record<Mode, string>> = {
  running: 'Running',
  saved: 'Saved',
  waiting: 'Waiting',
  done: 'Done',
};

const secondsPerStep = 1.9;
const toneOf = (mode: Mode): Tone => (mode === 'running' || mode === 'done' ? 'amber' : 'ice');
/** The first long wait: the moment that tells the most in a still picture. */
const waitingStep = 2;
const recentEvents = 4;

export function SnapshotWalk({ lines }: { readonly lines: Lines }) {
  const marks = marksIn(
    lines,
    steps.map(({ line }) => line),
  );
  const timeline = useTimeline({
    length: steps.length * secondsPerStep,
    still: (waitingStep + 1 / 2) * secondsPerStep,
  });
  const index = Math.min(steps.length - 1, Math.floor(timeline.time / secondsPerStep));
  const step = steps[index] ?? steps[0];
  if (step === undefined) {
    return null;
  }
  const into = progress(timeline.time, index * secondsPerStep, (index + 1) * secondsPerStep);
  const now = step.from + ((step.until ?? step.from) - step.from) * into;
  /** How much of the step at `position` has passed. */
  const filled = (position: number) => {
    if (position === index) {
      return into;
    }
    return position < index ? 1 : 0;
  };
  const marked = marks.get(step.line) ?? 0;
  const isSaved = step.mode === 'saved' || step.mode === 'waiting';
  return (
    <div ref={timeline.ref} class="columns">
      <div class="panel" data-lit={isSaved}>
        <div class="panel-bar">
          <span>approve.ista</span>
          <span data-tone={toneOf(step.mode)}>
            {isSaved ? 'saved at' : 'at'} line {marked + 1}
          </span>
        </div>
        <CodeLines lines={lines} marked={marked} tone={toneOf(step.mode)} />
        <div class="walk-controls">
          <ol class="walk-steps">
            {steps.map((each, position) => (
              <li key={each.event} data-long={each.mode === 'waiting'}>
                <button
                  type="button"
                  aria-label={`Step ${position + 1}: ${each.event}`}
                  aria-current={position === index ? 'step' : undefined}
                  onClick={() => timeline.seek(position * secondsPerStep)}
                >
                  <span data-mode={each.mode} style={{ width: `${filled(position) * 100}%` }} />
                </button>
              </li>
            ))}
          </ol>
          <div class="walk-legend">
            <span data-mode="running">running</span>
            <span data-mode="saved">saved</span>
            <span data-mode="waiting">waiting</span>
            <PauseButton timeline={timeline} subject="the run" />
          </div>
        </div>
      </div>
      <div class="panel instance">
        <div class="instance-head">
          <div>
            <p class="small-label">one run of approve</p>
            <p class="clock">{weekTime(now)}</p>
          </div>
          <span class="pill" data-tone={toneOf(step.mode)}>
            {modeNames[step.mode]}
          </span>
        </div>
        <p class="instance-place">
          <span class="small-label">running on</span>
          {step.machine ?? 'nothing: it is only a snapshot'}
        </p>
        <div class="instance-part">
          <p class="small-label">what is saved</p>
          <dl>
            {Object.entries(step.snapshot).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div class="instance-part">
          <p class="small-label">what happened</p>
          <ol class="events">
            {steps
              .slice(0, index + 1)
              .slice(-recentEvents)
              .toReversed()
              .map((each) => (
                <li key={each.event}>
                  <time>{weekTime(each.from)}</time>
                  {each.event}
                </li>
              ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

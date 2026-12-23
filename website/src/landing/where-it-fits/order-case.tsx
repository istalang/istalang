/** An order whose courier can't be booked: each step done is undone, the newest first. */

import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn, type Tone } from '../code/lines.ts';
import { duration, hour } from '../motion/calendar.ts';
import { progress, useTimeline } from '../motion/use-timeline.ts';
import { Picture } from './use-case.tsx';

interface Stage {
  readonly name: string;
  readonly from: number;
  readonly to: number;
  /** Words of the line it runs. */
  readonly line: string;
  readonly done: string;
  readonly mode?: 'waits' | 'fails';
}

const packingTime = 52 * hour;

const forward: readonly Stage[] = [
  { name: 'reserve stock', from: 0, to: 1, line: 'reserveStock(', done: 'held' },
  { name: 'charge card', from: 1, to: 2, line: 'chargeCard(', done: '$129' },
  {
    name: 'warehouse packs',
    from: 2,
    to: 4.4,
    line: 'await parcels',
    done: 'packed',
    mode: 'waits',
  },
  {
    name: 'book courier',
    from: 4.4,
    to: 5.4,
    line: 'bookCourier(',
    done: 'no courier',
    mode: 'fails',
  },
];
const failedAt = 5.4;
const undoing: readonly Stage[] = [
  { name: 'refund card', from: 6, to: 7, line: 'refundCard(', done: 'refunded' },
  { name: 'release stock', from: 7, to: 8, line: 'releaseStock(', done: 'released' },
];
const undoneAt = 8;
const everyStage = [...forward, ...undoing];

export function OrderCase({ lines }: { readonly lines: Lines }) {
  const marks = marksIn(
    lines,
    everyStage.map(({ line }) => line),
  );
  const timeline = useTimeline({ length: 11, still: 9 });
  const { time } = timeline;
  const current = everyStage.find(({ from, to }) => time >= from && time < to);
  const { status, tone, summary } = standing(time, current);
  return (
    <>
      <CodeLines lines={lines} marked={marks.get(current?.line ?? '')} tone={tone} />
      <div ref={timeline.ref}>
        <Picture name="order" status={status} tone={tone} timeline={timeline} summary={summary}>
          <p class="small-label">done in order</p>
          <Stages stages={forward} time={time} />
          <p class="small-label" data-tone="error" data-dim={time < failedAt}>
            undone, newest first
          </p>
          <Stages stages={undoing} time={time} />
        </Picture>
      </div>
    </>
  );
}

interface Standing {
  readonly status: string;
  readonly tone: Tone;
  readonly summary: string;
}

function standing(time: number, current: Stage | undefined): Standing {
  if (time >= undoneAt) {
    return {
      status: 'undone',
      tone: 'ice',
      summary: 'Returned the error, with the card refunded and the stock released.',
    };
  }
  if (time >= failedAt) {
    return {
      status: 'undoing',
      tone: 'error',
      summary: 'No courier: every step done so far is undone.',
    };
  }
  return current?.mode === 'waits'
    ? {
        status: 'waiting',
        tone: 'ice',
        summary: 'Saved, and nothing runs while the warehouse packs.',
      }
    : { status: 'running', tone: 'amber', summary: 'Each step is kept with how to undo it.' };
}

function Stages({ stages, time }: { readonly stages: readonly Stage[]; readonly time: number }) {
  return (
    <ol class="stages">
      {stages.map(({ name, from, to, done, mode }) => {
        const isDone = time >= to;
        const isOn = time >= from && !isDone;
        const passed = progress(time, from, to);
        return (
          <li key={name} data-on={isOn} data-done={isDone} data-mode={mode}>
            <span class="stage-name">{name}</span>
            <span class="track">
              <span style={{ width: `${passed * 100}%` }} />
            </span>
            <span class="stage-note">
              {stageNote({
                isDone,
                isOn,
                done,
                waited: mode === 'waits' ? passed * packingTime : undefined,
              })}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

interface StageNote {
  readonly isDone: boolean;
  readonly isOn: boolean;
  readonly done: string;
  /** For a stage that waits, how long it has. */
  readonly waited: number | undefined;
}

function stageNote({ isDone, isOn, done, waited }: StageNote): string {
  if (isDone) {
    return done;
  }
  if (!isOn) {
    return '–';
  }
  return waited === undefined ? 'now' : duration(waited);
}

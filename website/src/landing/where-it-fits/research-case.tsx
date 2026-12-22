/** An agent's work as it happens: short calls, and long waits for a tool and for a person. */

import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn } from '../code/lines.ts';
import { duration, hour, minute } from '../motion/calendar.ts';
import { progress, useTimeline } from '../motion/use-timeline.ts';
import { Picture } from './use-case.tsx';

interface Entry {
  readonly text: string;
  readonly from: number;
  readonly line: string;
  /** A wait, until when, and how long it is in the agent's own time. */
  readonly wait?: { readonly to: number; readonly seconds: number };
}

const entries: readonly Entry[] = [
  { text: 'the model writes a first draft', from: 0, line: 'let draft' },
  {
    text: 'waits for the analyst',
    from: 1,
    line: 'let review',
    wait: { to: 3.6, seconds: 6.2 * hour },
  },
  { text: 'she asks: what about Q3 margins?', from: 3.6, line: 'while not' },
  {
    text: 'waits for the filings search',
    from: 4.6,
    line: 'await search',
    wait: { to: 6.2, seconds: 47 * minute },
  },
  { text: 'the model revises the draft', from: 6.2, line: 'await write(found' },
  {
    text: 'waits for the analyst again',
    from: 7.2,
    line: '    review = await',
    wait: { to: 9.4, seconds: 19 * hour },
  },
  { text: 'approved: the report is returned', from: 9.4, line: 'draft.text' },
];

export function ResearchCase({ lines }: { readonly lines: Lines }) {
  const marks = marksIn(
    lines,
    entries.map(({ line }) => line),
  );
  const timeline = useTimeline({ length: 12.5, still: 11 });
  const { time } = timeline;
  const begun = entries.filter(({ from }) => time >= from);
  const current = begun.at(-1) ?? entries[0];
  const waited = entries.reduce((sum, { from, wait }) => sum + waitedIn(time, from, wait), 0);
  const isWaiting = current?.wait !== undefined;
  const standing = isWaiting ? 'waiting' : 'running';
  const isDone = begun.length === entries.length;
  return (
    <>
      <CodeLines
        lines={lines}
        marked={marks.get(current?.line ?? '')}
        tone={isWaiting ? 'ice' : 'amber'}
      />
      <div ref={timeline.ref}>
        <Picture
          name="research agent"
          status={isDone ? 'done' : standing}
          tone={isWaiting ? 'ice' : 'amber'}
          timeline={timeline}
          summary={`Waited ${duration(waited)} so far, with no process kept alive for it.`}
        >
          <ol class="log">
            {entries.map(({ text, from, wait }) => (
              <li key={text} data-begun={time >= from} data-wait={wait !== undefined}>
                <span>{text}</span>
                {wait !== undefined && (
                  <>
                    <span class="log-time">
                      {time >= from ? duration(waitedIn(time, from, wait)) : ''}
                    </span>
                    <span class="track striped">
                      <span style={{ width: `${progress(time, from, wait.to) * 100}%` }} />
                    </span>
                  </>
                )}
              </li>
            ))}
          </ol>
        </Picture>
      </div>
    </>
  );
}

const waitedIn = (time: number, from: number, wait: Entry['wait']) =>
  wait === undefined ? 0 : progress(time, from, wait.to) * wait.seconds;

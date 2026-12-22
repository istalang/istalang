/**
 * An approval as an app: the employee's screen and the manager's, both showing one process that
 * waits, reminds and gives up. A reader may answer as the manager; else she does on Thursday.
 */

import { useState } from 'preact/hooks';
import { CodeLines } from '../code/code-lines.tsx';
import { type Lines, marksIn } from '../code/lines.ts';
import { day, hour, weekdays, weekTime } from '../motion/calendar.ts';
import { progress, useTimeline } from '../motion/use-timeline.ts';
import { Picture } from './use-case.tsx';

/** In seconds of the page's time: the days until her own answer, and one whole run. */
const waitLength = 7;
const runLength = 11;
/** In days after the request. */
const answeredAfter = 3.07;
const reminderShownFor = 0.12;
const sentAt = 9 * hour;
const workdays = weekdays.slice(0, 5);

interface Answer {
  readonly isApproved: boolean;
  /** Days after the request was sent. */
  readonly after: number;
  /** When in the run it was given. */
  readonly at: number;
}

/** How the request stands at a moment of the run. */
interface Standing {
  readonly answer: Answer | undefined;
  /** Days since it was sent, until it was answered. */
  readonly after: number;
  readonly reminders: number;
  readonly isReminding: boolean;
}

/** The standing at `time`, with the answer the reader gave in this run, if they did. */
function standing(time: number, given: Answer | undefined): Standing {
  const passed = progress(time, 0, waitLength) * answeredAfter;
  // An answer belongs to the run it was given in: the next starts over.
  const own = given !== undefined && time >= given.at ? given : undefined;
  const hers = { isApproved: true, after: answeredAfter, at: waitLength };
  const answer = own ?? (passed >= answeredAfter ? hers : undefined);
  const after = answer?.after ?? passed;
  const reminders = Math.floor(after);
  return {
    answer,
    after,
    reminders,
    isReminding: answer === undefined && reminders > 0 && after - reminders < reminderShownFor,
  };
}

/** Words of the line that runs, or is waited at. */
const words = {
  answered: 'as decision: decision',
  reminding: 'remind(req.manager',
  waiting: 'await select',
} as const;

function lineOf({ answer, isReminding }: Standing): string {
  if (answer !== undefined) {
    return words.answered;
  }
  return isReminding ? words.reminding : words.waiting;
}

export function LeaveCase({ lines }: { readonly lines: Lines }) {
  const marks = marksIn(lines, Object.values(words));
  const timeline = useTimeline({ length: runLength, still: 5 });
  const [given, setGiven] = useState<Answer>();
  const now = standing(timeline.time, given);
  const isAnswered = now.answer !== undefined;
  return (
    <>
      <CodeLines
        lines={lines}
        marked={marks.get(lineOf(now))}
        tone={isAnswered || now.isReminding ? 'amber' : 'ice'}
      />
      <div ref={timeline.ref}>
        <Picture
          name="leave request"
          status={isAnswered ? 'answered' : 'waiting'}
          tone={isAnswered ? 'amber' : 'ice'}
          timeline={timeline}
          summary={
            isAnswered
              ? 'Answered: the deadline and the reminders are cancelled.'
              : 'Nothing is running: the request is a snapshot until something happens.'
          }
        >
          <Screens
            standing={now}
            onAnswer={(isApproved) => setGiven({ isApproved, after: now.after, at: timeline.time })}
          />
          <Week after={now.after} reminders={now.reminders} />
          <p class="clock small">{weekTime(sentAt + now.after * day)}</p>
        </Picture>
      </div>
    </>
  );
}

interface ScreensProps {
  readonly standing: Standing;
  readonly onAnswer: (isApproved: boolean) => void;
}

function Screens({ standing: { answer, reminders }, onAnswer }: ScreensProps) {
  const outcome = answer?.isApproved === false ? 'Declined' : 'Approved';
  const times = reminders === 1 ? 'once' : `${reminders} times`;
  return (
    <div class="screens">
      <section class="screen" aria-label="Sam’s screen">
        <p class="small-label">Sam’s screen</p>
        <p class="screen-title">Three days off</p>
        <p class="screen-line">Sent {weekTime(sentAt)}</p>
        <p class="screen-line" data-tone={answer === undefined ? 'ice' : 'amber'}>
          {answer === undefined ? 'Waiting for Dana' : `${outcome} by Dana`}
        </p>
      </section>
      <section class="screen" aria-label="Dana’s screen">
        <p class="small-label">Dana’s screen</p>
        <p class="screen-title">Sam asks for three days</p>
        <p class="screen-line">{reminders === 0 ? 'New today' : `Reminded ${times}`}</p>
        {answer === undefined ? (
          <p class="screen-actions">
            <button type="button" class="small-button strong" onClick={() => onAnswer(true)}>
              Approve
            </button>
            <button type="button" class="small-button" onClick={() => onAnswer(false)}>
              Decline
            </button>
          </p>
        ) : (
          <p class="screen-line" data-tone="amber">
            {outcome}
          </p>
        )}
      </section>
    </div>
  );
}

/** Where `after` days from the request stands in the week, in percent: it was sent at nine. */
const inWeek = (after: number) => ((after + sentAt / day) / workdays.length) * 100;

function Week({ after, reminders }: { readonly after: number; readonly reminders: number }) {
  return (
    <div class="week" aria-hidden="true">
      <ol>
        {workdays.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ol>
      <span class="track striped">
        <span style={{ width: `${inWeek(after)}%` }} />
      </span>
      {Array.from({ length: reminders }, (_, index) => index + 1).map((each) => (
        <span key={each} class="week-mark" style={{ left: `${inWeek(each)}%` }} />
      ))}
    </div>
  );
}

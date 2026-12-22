/**
 * An approval as an app: the employee's screen and the manager's, both showing one process that
 * waits, reminds and gives up. A reader may answer as the manager; else she does on Thursday.
 */

import { useState } from 'preact/hooks';
import { CodeLines, type Lines, lineWith } from '../code/code-lines.tsx';
import { day, hour, weekTime } from '../motion/calendar.ts';
import { progress, useTimeline } from '../motion/use-timeline.ts';
import { Picture } from './use-case.tsx';

/** How long the days until her own answer take, and one whole run, in seconds. */
const waitLength = 7;
const runLength = 11;
const answeredAfter = 3.07;
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const sentAt = 9 * hour;
/** A day of the calendar starts at midnight, and the request is sent at nine. */
const morning = sentAt / day;

interface Answer {
  readonly isApproved: boolean;
  /** Days after the request was sent. */
  readonly after: number;
  /** When in the run it was given. */
  readonly at: number;
}

export function LeaveCase({ lines }: { readonly lines: Lines }) {
  const timeline = useTimeline({ length: runLength, still: 5 });
  const [given, setGiven] = useState<Answer>();
  // An answer belongs to the run it was given in: the next starts over.
  const own = given !== undefined && timeline.time >= given.at ? given : undefined;
  const passed = progress(timeline.time, 0, waitLength) * answeredAfter;
  const hers: Answer | undefined =
    passed >= answeredAfter
      ? { isApproved: true, after: answeredAfter, at: waitLength }
      : undefined;
  const answer = own ?? hers;
  const after = answer?.after ?? passed;
  const reminders = Math.floor(after);
  const isReminding = answer === undefined && after >= 1 && after - reminders < 0.12;
  const decide = (isApproved: boolean) =>
    setGiven({ isApproved, after: passed, at: timeline.time });

  const marked =
    answer === undefined
      ? isReminding
        ? 'remind(req.manager'
        : 'await select'
      : 'as answer: answer';
  const outcome = answer?.isApproved === false ? 'Declined' : 'Approved';
  return (
    <>
      <CodeLines
        lines={lines}
        marked={lineWith(lines, marked)}
        tone={answer !== undefined || isReminding ? 'amber' : 'ice'}
      />
      <div ref={timeline.ref}>
        <Picture
          name="leave request"
          status={answer === undefined ? 'waiting' : 'answered'}
          tone={answer === undefined ? 'ice' : 'amber'}
          timeline={timeline}
          summary={
            answer === undefined
              ? 'Nothing is running: the request is a snapshot until something happens.'
              : 'Answered: the deadline and the reminders are cancelled.'
          }
        >
          <div class="screens">
            <section class="screen" aria-label="Sam's screen">
              <p class="small-label">Sam’s screen</p>
              <p class="screen-title">Three days off</p>
              <p class="screen-line">Sent {weekTime(sentAt)}</p>
              <p class="screen-line" data-tone={answer === undefined ? 'ice' : 'amber'}>
                {answer === undefined ? 'Waiting for Dana' : `${outcome} by Dana`}
              </p>
            </section>
            <section class="screen" aria-label="Dana's screen">
              <p class="small-label">Dana’s screen</p>
              <p class="screen-title">Sam asks for three days</p>
              <p class="screen-line">
                {reminders === 0
                  ? 'New today'
                  : `Reminded ${reminders === 1 ? 'once' : `${reminders} times`}`}
              </p>
              {answer === undefined ? (
                <p class="screen-actions">
                  <button type="button" class="small-button strong" onClick={() => decide(true)}>
                    Approve
                  </button>
                  <button type="button" class="small-button" onClick={() => decide(false)}>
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
          <div class="week" aria-hidden="true">
            <ol>
              {days.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ol>
            <span class="track striped">
              <span style={{ width: `${((after + morning) / days.length) * 100}%` }} />
            </span>
            {Array.from({ length: reminders }, (_, index) => index + 1).map((each) => (
              <span
                key={each}
                class="week-mark"
                style={{ left: `${((each + morning) / days.length) * 100}%` }}
              />
            ))}
          </div>
          <p class="clock small">{weekTime(sentAt + after * day)}</p>
        </Picture>
      </div>
    </>
  );
}

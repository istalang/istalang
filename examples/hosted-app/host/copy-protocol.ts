/**
 * What both ends of a copy do alike, the tab and the server: a batch of events fed to a copy is
 * one activation of its door, whose reports, one per event, read as one; and the answers a server's
 * copy fetched reach another copy as `Answer` events. wire.ts holds the types; this, their reading.
 */

import type { Event, Json, Report } from './wire.ts';

/** The reports of one batch to a copy, as one: every patch in order, the last word on the rest. */
export function mergedReports(reports: readonly Report[]): Report {
  return {
    patches: reports.flatMap((report) => report.patches),
    needs: reports.at(-1)?.needs ?? [],
    answers: Object.assign({}, ...reports.map((report) => report.answers)),
    draft: Object.assign({}, ...reports.map((report) => report.draft)),
    pressed: reports.findLast((report) => report.pressed !== null)?.pressed ?? null,
  };
}

/** `answers`, by the cache key of the query each answers, as the events handing them to a copy. */
export const answerEvents = (answers: Readonly<Record<string, Json>>): Event[] =>
  Object.entries(answers).map(([cached, value]) => ({ _type: 'Answer', cached, value }));

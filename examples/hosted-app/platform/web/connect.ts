/**
 * A person's connection to the backend at `api`: their browser (host/browser) over `storage`, its
 * screen and its toasts, and the platform's routes, every request carrying the mock session's header.
 */

import { hc } from 'hono/client';
import { type BrowserOptions, connectBrowser } from '../../host/browser/browser.ts';
import { toastsOf } from '../../uikit/kit/toast.ts';
import { SESSION } from '../installation/installation.ts';
import type { slotRoutes } from '../slots/slots.ts';
import { screenOf } from './screen.ts';

/** The platform's routes, as the page's client calls them. */
type SlotRoutes = ReturnType<typeof slotRoutes>;

export interface ConnectOptions
  extends Omit<BrowserOptions, 'person' | 'url' | 'session' | 'externs'> {
  readonly api: string;
}

export function connectPerson(options: ConnectOptions, person: string) {
  const session = { headers: { [SESSION]: person } };
  const toasts = toastsOf();
  const browser = connectBrowser({
    ...options,
    person,
    url: `${options.api}/messages`,
    session,
    externs: toasts.externs,
  });
  const routes = hc<SlotRoutes>(options.api, {
    ...session,
    ...(options.fetch && { fetch: options.fetch }),
  });
  return {
    browser,
    screen: screenOf(browser.executor),
    toasts,
    me: async () => (await answered(routes.me.$get())).json(),
    /** Has `app` show the person its page `page`, its process started on the first visit. */
    openPage: (app: string, page: string) =>
      answered(routes.pages[':app'][':page'].$post({ param: { app, page } })),
    startService: (app: string, service: string) =>
      answered(routes.services[':app'][':service'].$post({ param: { app, service } })),
  };
}

/** What a person's page reads of `GET /me`. */
export type Me = Awaited<ReturnType<ReturnType<typeof connectPerson>['me']>>;

/** `response`, refused when it isn't OK. */
async function answered<R extends Response>(response: Promise<R>): Promise<R> {
  const answer = await response;
  if (!answer.ok) {
    throw new Error(`${answer.url} answered ${answer.status}.`);
  }
  return answer;
}

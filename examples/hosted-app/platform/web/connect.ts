/**
 * A person's connection to the backend at `api`: their browser (host/browser) over `storage`, its
 * screen, and the platform's routes, every request carrying the mock session's header.
 */

import { type BrowserOptions, connectBrowser } from '../../host/browser/browser.ts';
import { SESSION } from '../installation/installation.ts';
import { screenOf } from './screen.ts';

export interface ConnectOptions extends Omit<BrowserOptions, 'person' | 'url' | 'session'> {
  readonly api: string;
}

export function connectPerson(options: ConnectOptions, person: string) {
  const session = { headers: { [SESSION]: person } };
  const browser = connectBrowser({ ...options, person, url: `${options.api}/messages`, session });
  const request = async (path: string, method = 'GET') => {
    const response = await (options.fetch ?? fetch)(`${options.api}${path}`, {
      ...session,
      method,
    });
    if (!response.ok) {
      throw new Error(`${path} answered ${response.status}.`);
    }
    // Only a GET answers with a body; a POST is a message sent, answered with none.
    return method === 'GET' ? ((await response.json()) as unknown) : undefined;
  };
  return {
    browser,
    screen: screenOf(browser.executor),
    me: () => request('/me') as Promise<never>,
    /** Has `app` show the person its page `page`, its process started on the first visit. */
    openPage: (app: string, page: string) => request(`/pages/${app}/${page}`, 'POST'),
    startService: (app: string, service: string) => request(`/services/${app}/${service}`, 'POST'),
  };
}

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
    return (await response.json()) as unknown;
  };
  return {
    browser,
    screen: screenOf(browser.executor),
    me: () => request('/me') as Promise<never>,
    /** Starts the page for the person, once; its context's name. */
    openPage: async (page: string) =>
      ((await request(`/pages/${page}`, 'POST')) as { readonly context: string }).context,
    startService: (service: string) => request(`/services/${service}`, 'POST'),
  };
}

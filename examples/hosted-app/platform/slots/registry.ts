/**
 * What the installed apps registered (contract/app.ista): each app's title and summary, its roles,
 * pages and services, filed under the app whose process called, since each app's externs are bound
 * for it, in memory as everything of the backend is.
 */

import type { HostExterns } from '../../host/executor/externs.ts';

/** A role as it crosses: its variant. */
export interface Role {
  readonly _type: string;
}

/** A page or a service, and the roles it is listed to; everyone's when none. */
export interface Slot {
  readonly app: string;
  readonly key: string;
  readonly title: string;
  readonly description?: string;
  readonly roles: readonly string[] | null;
}

interface Registered {
  title: string;
  summary: string;
  readonly roles: Map<string, string>;
  readonly pages: Map<string, Slot>;
  readonly services: Map<string, Slot>;
}

const namesOf = (roles: readonly Role[] | null) => roles?.map((role) => role._type) ?? null;

export function registryOf() {
  const apps = new Map<string, Registered>();
  const of = (app: string) => {
    const registered = apps.get(app) ?? {
      title: app,
      summary: '',
      roles: new Map(),
      pages: new Map(),
      services: new Map(),
    };
    apps.set(app, registered);
    return registered;
  };
  return {
    /** The registration externs of `app`'s build. */
    externsOf: (app: string): HostExterns => ({
      '/lib/contract/app.setAppMetadata(String, String)': (title: string, summary: string) => {
        Object.assign(of(app), { title, summary });
        return null;
      },
      '/lib/contract/app.addRole(R, String)': (role: Role, title: string) => {
        of(app).roles.set(role._type, title);
        return null;
      },
      '/lib/contract/app.addPage(String, String, /std/prelude.Optional</std/prelude.Array<R>>)': (
        key: string,
        title: string,
        roles: readonly Role[] | null,
      ) => {
        of(app).pages.set(key, { app, key, title, roles: namesOf(roles) });
        return null;
      },
      '/lib/contract/app.addService(String, String, String, /std/prelude.Optional</std/prelude.Array<R>>)':
        (key: string, title: string, description: string, roles: readonly Role[] | null) => {
          of(app).services.set(key, { app, key, title, description, roles: namesOf(roles) });
          return null;
        },
    }),
    /** Every app's title, and every app's pages and services, those `admits` lets through. */
    listed: (admits: (slot: Slot) => boolean) => ({
      apps: [...apps].map(([app, { title }]) => ({ app, title })),
      pages: [...apps.values()].flatMap(({ pages }) => [...pages.values()].filter(admits)),
      services: [...apps.values()].flatMap(({ services }) => [...services.values()].filter(admits)),
    }),
  };
}

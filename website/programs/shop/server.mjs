/** The shop's web server: it takes orders and payments, and lets an operator see to frozen ones. */

// part: setup
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import process from 'node:process';
import { json } from 'node:stream/consumers';
import { Host } from 'ista/host';
import { encodeJson } from 'ista/json';
import { shopExterns } from './shop.mjs';
import { openDatabase, sqliteStore } from './store.mjs';

const builds = readdirSync(new URL('builds/', import.meta.url)).filter((file) =>
  file.endsWith('.mjs'),
);
const programs = await Promise.all(
  builds.sort().map(async (file) => (await import(`./builds/${file}`)).default.compiled),
);

const database = openDatabase(process.env.DATABASE ?? 'shop.db');
const host = new Host({
  programs,
  externs: shopExterns(database),
  store: sqliteStore(database),
  report: {
    logs: (records) => records.map(encodeJson).map((line) => console.error(line)),
    frozen: (name, { message, trace }) => console.error(`${name} froze: ${message}\n${trace}`),
    failed: (name, error) => console.error(`${name} will run again in a minute:`, error),
    refused: (name, { message }) => console.error(`${name} can't go on: ${message}`),
  },
});
host.resume();
// end

// part: routes
const statusOf = database.prepare('select * from orders where id = ?');

const routes = {
  'POST /orders': async (_, order) => {
    await host.begin(`order-${order.id}`, '/pkg/orders.place(/pkg/orders.Order)', [order]);
    return statusOf.get(order.id);
  },
  'POST /payments': async (_, { order, id, euros }) => {
    const answer = await host.call(`order-${order}`, '/pkg/orders.paid(String, Int)', [id, euros]);
    if (answer?.kind === 'panicked') {
      const ended = host.where(`order-${order}`).state.kind === 'terminated';
      throw new Error(
        ended ? `Order ${order} has ended.` : `Order ${order} is frozen. Send this again later.`,
      );
    }
    return statusOf.get(order);
  },
  'GET /orders': (id) => statusOf.get(id),
  'GET /outbox': () => database.prepare('select * from outbox').all(),
  'POST /shelves': (_, { item, shelf }) => {
    database.prepare('insert or replace into shelves values (?, ?)').run(item, shelf);
  },
  'GET /waiting': (id) => host.where(`order-${id}`),
  'GET /versions': () => host.versions(),
  'GET /frozen': () => host.frozen(),
  'POST /retry': (id) => host.retry(`order-${id}`),
  'POST /end': (id) => host.end(`order-${id}`),
};
// end

// part: server
const server = createServer(async (request, response) => {
  const [, path, id] = request.url.split('/');
  const route = routes[`${request.method} /${path}`];
  try {
    if (route === undefined) {
      response.writeHead(404).end();
      return;
    }
    const body = request.method === 'POST' && id === undefined ? await json(request) : undefined;
    response.setHeader('content-type', 'application/json');
    response.end(`${encodeJson((await route(id, body)) ?? null)}\n`);
  } catch (error) {
    response.writeHead(error.name === 'Refusal' ? 404 : 500).end(`${error.message}\n`);
  }
});
server.listen(process.env.PORT ?? 3000, () => {
  console.error(`Listening on http://localhost:${server.address().port}`);
});
// end

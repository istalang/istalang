/** The program's host: a web page per person, which shows their screen and says what they do on it. */

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import process from 'node:process';
import { json } from 'node:stream/consumers';

// Each person's screen, and the pages it is open in.
const people = new Map();

function person(name) {
  if (!people.has(name)) {
    people.set(name, { parts: [{ _type: 'Text', text: 'Nothing yet.' }], pages: new Set() });
  }
  return people.get(name);
}

const send = (open, parts) => open.write(`data: ${JSON.stringify(parts)}\n\n`);

// What people did that the program hasn't taken yet, and its wait for more.
const acts = [];
let waiting;

function deliver() {
  if (waiting && acts.length > 0) {
    waiting(acts.shift());
    waiting = undefined;
  }
}

export default {
  '/pkg/screen.draw(String, /std/prelude.Array</pkg/screen.Part>)': (name, parts) => {
    const { pages } = Object.assign(person(name), { parts });
    for (const open of pages) {
      send(open, parts);
    }
  },
  '/pkg/main.nextAct()': () =>
    new Promise((resolve) => {
      waiting = resolve;
      deliver();
    }),
  '/pkg/expense.pay(String, Int)': (name, amount) => {
    console.error(`Paid ${name} ${amount} euros.`);
  },
};

const page = readFileSync(new URL('page.html', import.meta.url));

createServer(async (request, response) => {
  const [, name, what] = request.url.split('/');
  if (what === undefined) {
    response.setHeader('content-type', 'text/html').end(page);
  } else if (what === 'screen') {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    person(name).pages.add(response);
    request.on('close', () => person(name).pages.delete(response));
    send(response, person(name).parts);
  } else {
    acts.push([name, await json(request)]);
    deliver();
    response.end();
  }
}).listen(process.env.PORT ?? 3000);

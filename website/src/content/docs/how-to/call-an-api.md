---
title: Call an API or an AI model
description: Declare the call as an extern, answer it with fetch in your host, and hand it over with runtime.delegate so it survives a restart.
references:
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/14-persistence/00-persistence.md
  - src/stdlib/futures/futures.ista
  - website/src/content/docs/how-to/idempotent-calls.md
---

A program has no network of its own. It says what it needs, and your host makes the request.

## Declare it

```ista title="weather.ista"
from '/std/runtime' import * as runtime

struct Weather { city: String, celsius: Float }

extern live async fn fetchWeather(city: String) -> Result<Weather>

ista async fn weatherIn(city: String) -> Result<Weather>:
  await runtime.delegate fetchWeather(city)
```

- It is `live async`, since the answer takes a while.
- It returns a `Result`, since a service can fail.
- `weatherIn` hands the call over as a job. The workflow is saved while it waits, and the job runs again if the process stops halfway.

## Answer it in the host

```js title="host.mjs"
const failed = (code, message) => ({ _type: 'Err', error: { code, message } });

export default {
  '/pkg/weather.fetchWeather(String)': async (city) => {
    try {
      const query = new URLSearchParams({ city, key: process.env.WEATHER_KEY });
      const response = await fetch(`https://weather.example/v1/now?${query}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        return failed('http', `The weather service answered ${response.status}.`);
      }
      const { name, temperature } = await response.json();
      return { _type: 'Ok', value: { city: name, celsius: temperature } };
    } catch (error) {
      return failed('network', error.message);
    }
  },
};
```

- **The secret stays here.** The program never sees it.
- **Give the request a limit.** Without one, a service that never answers keeps the job waiting.
- **Return an `Err` for what can go wrong.** If the promise rejects instead, `ista run` stops with a panic, and in your own host the whole step [fails and isn't saved](/how-to/node-host/#when-a-function-of-yours-fails).
- **Give back what the type says.** Pick the fields the program needs. An answer of another shape is refused when it arrives.

To try it, add a `main` that asks:

```ista title="weather.ista"
live async fn main() -> String:
  match await runtime.run("weather") weatherIn("Bern"):
    case Ok(weather): `${weather.celsius} °C in ${weather.city}`
    case Err(error): error.message
```

```sh
npx ista run weather.ista --host host.mjs
```

For production, put the function in [your own host](/how-to/node-host/).

:::caution[Watch out]
After a crash the request can be sent again. For one that only reads, that is harmless. For one that pays, orders or sends, pass an id of your own: see [Make an external call safe to repeat](/how-to/idempotent-calls/).
:::

## An AI model

A model is one more slow service. Ask it for JSON, and let the type check what comes back:

```ista title="triage.ista"
from '/std/futures' import * as futures
from '/std/json' import * as json
from '/std/runtime' import * as runtime

enum Urgency { Low, High(reason: String) }

struct Ticket { topic: String, urgency: Urgency }

extern live async fn askModel(prompt: String) -> Result<String>

ista async fn read(email: String) -> Result<Ticket>:
  const prompt = `Read this email. Answer only with JSON:
{"topic": "…", "urgency": {"_type": "Low"}}
or, if it can't wait,
{"topic": "…", "urgency": {"_type": "High", "reason": "…"}}

${email}`
  const reply = (await runtime.delegate askModel(prompt))?
  json.parse<Ticket>(reply)

ista async fn triage(email: String) -> Result<Ticket>:
  await futures.retry(times: 3, backoff: 1s) read(email)
```

A reply that isn't a `Ticket` is an `Err`, like a model that is busy, so `retry` covers both. The part of the program after `triage` only ever sees a real `Ticket`.

A model's answer is saved when it arrives. A restart later on doesn't ask again.

## Many calls, or a stream

- [Run work in parallel](/how-to/parallel/) makes several at once.
- For an answer that comes piece by piece, collect the pieces in the host, and give back the whole. To show progress meanwhile, let the host send it to the screen itself.

## See also

- [An AI agent that waits for people](/tutorials/agent/).
- [Externs and values at the boundary](/reference/externs/), for how each type looks in JSON.
